import 'dart:async';

import 'package:commutex/app/routes.dart';
import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/vehicles/domain/vehicle.dart';
import 'package:commutex/features/vehicles/domain/vehicle_rules.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

String _edit(String id) =>
    Uri(path: Routes.vehicleEdit, queryParameters: {'id': id}).toString();

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakeVehicleRepository vehicles;
  late FakeCompanyRepository company;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    vehicles = FakeVehicleRepository();
    company = FakeCompanyRepository();
  });

  Future<ProviderContainer> open(WidgetTester tester, String location,
      {Size size = const Size(390, 844)}) async {
    final c = await pumpApp(tester,
        auth: auth,
        users: users,
        vehicles: vehicles,
        company: company,
        size: size);
    await openRoute(tester, c, location);
    return c;
  }

  Future<void> fillForm(
    WidgetTester tester, {
    String make = 'Maruti Suzuki',
    String model = 'Swift',
    String registration = 'KA01AB1234',
    bool acceptRules = true,
  }) async {
    await typeInto(tester, 'vehicle-make', make);
    await typeInto(tester, 'vehicle-model', model);
    await typeInto(tester, 'vehicle-registration', registration);
    if (acceptRules) await tapKey(tester, 'vehicle-accept-rules');
  }

  group('my vehicles', () {
    testWidgets('shows placeholders while loading, then the vehicles',
        (tester) async {
      final gate = Completer<void>();
      vehicles
        ..listGate = gate.future
        ..vehicles = [buildVehicle()];
      await open(tester, Routes.vehicles);
      expect(find.byType(Skeleton), findsWidgets);
      expect(find.text('Maruti Suzuki Swift'), findsNothing);

      gate.complete();
      await settle(tester);
      expect(find.text('Maruti Suzuki Swift'), findsOneWidget);
    });

    testWidgets(
        'a verified vehicle shows the insurance date its company recorded; once it has passed, the reason is explained',
        (tester) async {
      vehicles.vehicles = [
        buildVehicle(status: 'VERIFIED', insuranceValidUntil: '2027-03-31'),
        buildVehicle(
          id: 'veh-2',
          make: 'Hyundai',
          model: 'i20',
          registrationNumber: 'DL1CAB1234',
          status: 'VERIFIED',
          eligible: false,
          ineligibleReason: 'INSURANCE_EXPIRED',
          insuranceValidUntil: '2026-10-01',
        ),
      ];
      await open(tester, Routes.vehicles, size: const Size(390, 1800));
      expect(
          find.text(
              'Insurance recorded by your company: valid until 2027-03-31'),
          findsOneWidget);
      expect(
          find.text(
              'Insurance recorded by your company: valid until 2026-10-01'),
          findsOneWidget);
      expect(
          find.text(VehicleRules.ineligibleMessage(
              IneligibleReason.insuranceExpired)),
          findsOneWidget);
    });

    testWidgets('a vehicle nobody has verified shows no insurance line',
        (tester) async {
      vehicles.vehicles = [buildVehicle()];
      await open(tester, Routes.vehicles);
      expect(find.byKey(const Key('insurance-until')), findsNothing);
    });

    testWidgets('an empty list explains itself and offers to add a vehicle',
        (tester) async {
      await open(tester, Routes.vehicles);
      expect(find.text('No vehicles yet'), findsOneWidget);
      expect(find.textContaining('You do not need one to find rides'),
          findsOneWidget);

      await tapText(tester, 'Add a vehicle');
      expect(find.byKey(const Key('vehicle-make')), findsOneWidget);
    });

    testWidgets(
        'each vehicle shows an honest status, and "verified" names who verified it',
        (tester) async {
      vehicles.vehicles = [
        buildVehicle(color: 'White'),
        buildVehicle(
          id: 'veh-2',
          category: 'TWO_WHEELER',
          make: 'Honda',
          model: 'Activa',
          registrationNumber: 'KA05MN9876',
          capacity: 1,
          status: 'VERIFIED',
        ),
        buildVehicle(
          id: 'veh-3',
          make: 'Tata',
          model: 'Nexon',
          registrationNumber: 'MH12DE1433',
          capacity: 5,
          status: 'REJECTED',
          note: 'The plate is unreadable',
          eligible: false,
          ineligibleReason: 'REJECTED',
        ),
        buildVehicle(
          id: 'veh-4',
          make: 'Hyundai',
          model: 'i20',
          registrationNumber: 'DL1CAB1234',
          capacity: 4,
          eligible: false,
          ineligibleReason: 'VERIFICATION_REQUIRED',
        ),
      ];
      await open(tester, Routes.vehicles, size: const Size(390, 1800));

      expect(find.text('Maruti Suzuki Swift'), findsOneWidget);
      expect(find.text('KA01AB1234 · White'), findsOneWidget);
      expect(find.text('3 passenger seats'), findsOneWidget);
      expect(find.text('Self-declared'), findsNWidgets(2));

      expect(find.text('Honda Activa'), findsOneWidget);
      expect(find.text('1 pillion rider'), findsOneWidget);
      expect(find.text('Verified by Acme'), findsOneWidget);
      expect(find.textContaining('Verified'), findsOneWidget,
          reason: 'only the one company-verified vehicle says so');

      expect(find.text('Rejected'), findsOneWidget);
      expect(find.text('Reason: The plate is unreadable'), findsOneWidget);
      expect(
          find.text(VehicleRules.ineligibleMessage(IneligibleReason.rejected)),
          findsOneWidget);
      expect(
          find.text(VehicleRules.ineligibleMessage(
              IneligibleReason.verificationRequired)),
          findsOneWidget);
      expect(find.text('4 passenger seats'), findsOneWidget);
      expect(find.text('5 passenger seats'), findsOneWidget);
    });

    testWidgets('at the limit it says so instead of offering another',
        (tester) async {
      vehicles.vehicles = [
        for (var i = 1; i <= 5; i++)
          buildVehicle(id: 'veh-$i', model: 'Model $i')
      ];
      await open(tester, Routes.vehicles, size: const Size(390, 2400));
      expect(find.text('You have reached the limit of 5 vehicles.'),
          findsOneWidget);
      expect(find.text('Add another vehicle'), findsNothing);
    });

    testWidgets('below the limit it offers to add another', (tester) async {
      vehicles.vehicles = [buildVehicle()];
      await open(tester, Routes.vehicles);
      expect(find.text('Add another vehicle'), findsOneWidget);
    });

    testWidgets('a load failure is explained and can be retried',
        (tester) async {
      vehicles.listError = ApiException.network();
      await open(tester, Routes.vehicles);
      expect(find.textContaining('Check your connection'), findsOneWidget);

      vehicles
        ..listError = null
        ..vehicles = [buildVehicle()];
      await tapText(tester, 'Try again');
      expect(find.text('Maruti Suzuki Swift'), findsOneWidget);
    });

    testWidgets('removing asks first, and only then removes', (tester) async {
      vehicles.vehicles = [buildVehicle()];
      await open(tester, Routes.vehicles);

      await tapTooltip(tester, 'Vehicle actions');
      await tapText(tester, 'Remove');
      expect(find.text('Remove Maruti Suzuki Swift?'), findsOneWidget);
      await tapText(tester, 'Keep');
      expect(vehicles.calls, isNot(contains('delete')));
      expect(find.text('Maruti Suzuki Swift'), findsOneWidget);

      await tapTooltip(tester, 'Vehicle actions');
      await tapText(tester, 'Remove');
      await tapText(tester, 'Remove');
      expect(vehicles.calls, contains('delete'));
      expect(vehicles.lastId, 'veh-1');
      expect(find.text('Vehicle removed.'), findsOneWidget);
      expect(find.text('No vehicles yet'), findsOneWidget);
    });

    testWidgets(
        'a removal the server refuses is explained and nothing disappears',
        (tester) async {
      vehicles
        ..vehicles = [buildVehicle()]
        ..deleteError = const ApiException(
          code: 'VEHICLE_IN_USE',
          message:
              'This vehicle is part of upcoming rides, so it cannot be removed yet.',
          statusCode: 409,
        );
      await open(tester, Routes.vehicles);

      await tapTooltip(tester, 'Vehicle actions');
      await tapText(tester, 'Remove');
      await tapText(tester, 'Remove');
      expect(
          find.text(
              'This vehicle is part of upcoming rides, so it cannot be removed yet.'),
          findsOneWidget);
      expect(find.text('Maruti Suzuki Swift'), findsOneWidget);
    });

    testWidgets('tapping a vehicle opens it for editing', (tester) async {
      vehicles.vehicles = [buildVehicle()];
      await open(tester, Routes.vehicles);
      await tapText(tester, 'Maruti Suzuki Swift');
      expect(find.text('Edit vehicle'), findsOneWidget);
    });
  });

  group('adding a vehicle', () {
    testWidgets('needs every required field and the safety rules',
        (tester) async {
      await open(tester, Routes.vehicleNew);
      await tapButton(tester, 'Add vehicle');

      expect(find.text('Enter the make, for example Maruti Suzuki.'),
          findsOneWidget);
      expect(find.text('Enter the model, for example Swift.'), findsOneWidget);
      expect(find.text('Enter the registration number.'), findsOneWidget);
      expect(find.text('Accept the safety rules to add a vehicle.'),
          findsOneWidget);
      expect(vehicles.calls, isNot(contains('create')));
    });

    testWidgets('rejects an implausible registration number locally',
        (tester) async {
      await open(tester, Routes.vehicleNew);
      await fillForm(tester, registration: 'HELLO123');
      await tapButton(tester, 'Add vehicle');

      expect(find.textContaining('valid Indian registration number'),
          findsOneWidget);
      expect(vehicles.calls, isNot(contains('create')));
    });

    testWidgets(
        'the safety rules are shown before they can be accepted, and are honest about checks',
        (tester) async {
      await open(tester, Routes.vehicleNew);
      expect(find.text('Safety rules'), findsOneWidget);
      expect(find.textContaining('everyone will wear a seat belt'),
          findsOneWidget);
      expect(find.textContaining('CommuteX does not check these things'),
          findsOneWidget);
    });

    testWidgets(
        'adds a car with tidy values, the chosen seats and the accepted rules',
        (tester) async {
      await open(tester, Routes.vehicleNew);
      await typeInto(tester, 'vehicle-make', '  Maruti   Suzuki ');
      await typeInto(tester, 'vehicle-model', 'Swift');
      await typeInto(tester, 'vehicle-registration', 'ka 01-ab 1234');
      await tapTooltip(tester, 'More seats'); // 3 -> 4
      await tapKey(tester, 'vehicle-accept-rules');
      await tapButton(tester, 'Add vehicle');

      final sent = vehicles.lastDraft!;
      expect(sent.category, VehicleCategory.car);
      expect(sent.make, 'Maruti Suzuki');
      expect(sent.model, 'Swift');
      expect(sent.color, isNull);
      expect(sent.registrationNumber, 'KA01AB1234');
      expect(sent.passengerCapacity, 4);
      expect(sent.acceptSafetyRules, isTrue);

      // Back where it started, and told.
      expect(find.text('Vehicle added.'), findsOneWidget);
      expect(find.byKey(const Key('vehicle-make')), findsNothing);
      expect(find.textContaining('Hi, Priya'), findsOneWidget);
    });

    testWidgets('seats stay between one and six', (tester) async {
      await open(tester, Routes.vehicleNew);
      for (var i = 0; i < 10; i++) {
        if (tester
                .widget<IconButton>(
                    find.widgetWithIcon(IconButton, Icons.add_circle_outline))
                .onPressed ==
            null) {
          break;
        }
        await tapTooltip(tester, 'More seats');
      }
      expect(
          tester.widget<Text>(find.byKey(const Key('vehicle-capacity'))).data,
          '6');
      expect(
          tester
              .widget<IconButton>(
                  find.widgetWithIcon(IconButton, Icons.add_circle_outline))
              .onPressed,
          isNull);

      for (var i = 0; i < 10; i++) {
        if (tester
                .widget<IconButton>(find.widgetWithIcon(
                    IconButton, Icons.remove_circle_outline))
                .onPressed ==
            null) {
          break;
        }
        await tapTooltip(tester, 'Fewer seats');
      }
      expect(
          tester.widget<Text>(find.byKey(const Key('vehicle-capacity'))).data,
          '1');
    });

    testWidgets(
        "two-wheelers are unavailable until the company enables them, and it says why",
        (tester) async {
      await open(tester, Routes.vehicleNew);
      expect(find.text("Bike pooling isn't enabled by your company yet."),
          findsOneWidget);

      await tapText(tester, 'Two-wheeler');
      expect(find.text('Passenger seats'), findsOneWidget,
          reason: 'still a car: the bike segment is disabled');
      expect(find.textContaining('exactly one pillion'), findsNothing);
    });

    testWidgets(
        'a bike carries exactly one pillion rider and gets helmet rules',
        (tester) async {
      company = FakeCompanyRepository(buildCompany(allowTwoWheelers: true));
      await open(tester, Routes.vehicleNew);
      expect(find.text("Bike pooling isn't enabled by your company yet."),
          findsNothing);

      await tapText(tester, 'Two-wheeler');
      expect(find.text('A two-wheeler carries exactly one pillion rider.'),
          findsOneWidget);
      expect(find.text('Passenger seats'), findsNothing);
      expect(find.textContaining('helmets'), findsOneWidget);
      expect(find.textContaining('seat belt'), findsNothing);

      await fillForm(tester,
          make: 'Honda', model: 'Activa', registration: 'KA05MN9876');
      await tapButton(tester, 'Add vehicle');
      expect(vehicles.lastDraft!.category, VehicleCategory.twoWheeler);
      expect(vehicles.lastDraft!.passengerCapacity, 1);
    });

    testWidgets(
        'a duplicate registration is reported on the registration field and nothing is lost',
        (tester) async {
      vehicles.createError = const ApiException(
        code: 'VEHICLE_EXISTS',
        message: 'You already have a vehicle with this registration number.',
        statusCode: 409,
      );
      await open(tester, Routes.vehicleNew);
      await fillForm(tester);
      await tapButton(tester, 'Add vehicle');

      expect(
          find.text(
              'You already have a vehicle with this registration number.'),
          findsOneWidget);
      expect(fieldText(tester, 'vehicle-registration'), 'KA01AB1234');
      expect(fieldText(tester, 'vehicle-make'), 'Maruti Suzuki');
      expect(find.byKey(const Key('vehicle-make')), findsOneWidget,
          reason: 'the form stays open');
    });

    testWidgets("shows the server's field errors in place", (tester) async {
      vehicles.createError = const ApiException(
        code: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        statusCode: 400,
        fieldErrors: [
          FieldError('model', ['model contains invalid characters'])
        ],
      );
      await open(tester, Routes.vehicleNew);
      await fillForm(tester);
      await tapButton(tester, 'Add vehicle');
      expect(find.text('model contains invalid characters'), findsOneWidget);
    });

    testWidgets('other failures appear as a banner, keeping what was typed',
        (tester) async {
      vehicles.createError = ApiException.network();
      await open(tester, Routes.vehicleNew);
      await fillForm(tester);
      await tapButton(tester, 'Add vehicle');
      expect(find.textContaining('Check your connection'), findsOneWidget);
      expect(fieldText(tester, 'vehicle-model'), 'Swift');
    });
  });

  group('editing a vehicle', () {
    testWidgets(
        'shows the current values and sends only what changed, clearing the colour on request',
        (tester) async {
      vehicles.vehicles = [buildVehicle(color: 'White')];
      await open(tester, _edit('veh-1'));

      expect(find.text('Edit vehicle'), findsOneWidget);
      expect(fieldText(tester, 'vehicle-make'), 'Maruti Suzuki');
      expect(fieldText(tester, 'vehicle-model'), 'Swift');
      expect(fieldText(tester, 'vehicle-color'), 'White');
      expect(fieldText(tester, 'vehicle-registration'), 'KA01AB1234');
      expect(find.text('Safety rules'), findsNothing,
          reason: 'accepted once, when the vehicle was added');
      expect(find.textContaining('You accepted the safety rules on'),
          findsOneWidget);
      expect(find.byType(SegmentedButton<VehicleCategory>), findsNothing,
          reason: 'the type of vehicle cannot change');

      await typeInto(tester, 'vehicle-registration', 'ka05 mn 9876');
      await typeInto(tester, 'vehicle-color', '');
      await tapButton(tester, 'Save changes');

      final u = vehicles.lastUpdate!;
      expect(vehicles.lastId, 'veh-1');
      expect(u.make, isNull);
      expect(u.model, isNull);
      expect(u.registrationNumber, 'KA05MN9876');
      expect(u.clearColor, isTrue);
      expect(u.passengerCapacity, isNull);
      expect(find.text('Vehicle saved.'), findsOneWidget);
    });

    testWidgets('changing nothing sends nothing that would reset verification',
        (tester) async {
      vehicles.vehicles = [buildVehicle(status: 'VERIFIED')];
      await open(tester, _edit('veh-1'));
      await tapButton(tester, 'Save changes');

      final u = vehicles.lastUpdate!;
      expect(u.toJson(), isEmpty);
    });

    testWidgets(
        'a reviewed vehicle warns that changing its details means another review',
        (tester) async {
      vehicles.vehicles = [buildVehicle(status: 'VERIFIED')];
      await open(tester, _edit('veh-1'));
      expect(
          find.textContaining(
              'your company will need to review this vehicle again'),
          findsOneWidget);
    });

    testWidgets('a self-declared vehicle carries no such warning',
        (tester) async {
      vehicles.vehicles = [buildVehicle()];
      await open(tester, _edit('veh-1'));
      expect(find.textContaining('review this vehicle again'), findsNothing);
    });

    testWidgets('a vehicle that no longer exists says so', (tester) async {
      vehicles.vehicles = [buildVehicle()];
      await open(tester, _edit('nope'));
      expect(find.text('Vehicle not found'), findsOneWidget);
    });

    testWidgets('a bike keeps one pillion and shows no seat stepper',
        (tester) async {
      vehicles.vehicles = [
        buildVehicle(
            category: 'TWO_WHEELER',
            make: 'Honda',
            model: 'Activa',
            capacity: 1)
      ];
      await open(tester, _edit('veh-1'));
      expect(find.text('A two-wheeler carries exactly one pillion rider.'),
          findsOneWidget);
      expect(find.byTooltip('More seats'), findsNothing);
    });
  });
}
