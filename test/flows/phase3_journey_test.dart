import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/features/profile/domain/photo_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fakes.dart';
import '../helpers/in_memory_backend.dart';
import '../helpers/pump_app.dart';

/// A new employee who offers rides, from first sign-up to being ready for matching: vehicle, commute
/// and photo, with the home page's nudges following what has actually been done.
void main() {
  testWidgets(
      'a new driver adds a vehicle, a commute and a photo, and the nudges follow',
      (tester) async {
    final backend = InMemoryBackend();
    final vehicles = FakeVehicleRepository();
    final commute = FakeCommuteRepository();
    final photos = FakePhotoPicker()..next = PickedPhoto(tinyPng, 'image/png');
    await pumpApp(
      tester,
      auth: backend,
      users: backend,
      vehicles: vehicles,
      commute: commute,
      photos: photos,
      size: const Size(390, 1400),
    );

    // Sign up and get through profile setup as someone who offers rides.
    await tapText(tester, 'Create account');
    await typeInto(tester, 'register-email', 'dana@acme.test');
    await typeInto(tester, 'register-password', 'Sunrise-Commute-42');
    await tapText(tester, 'Create account');
    await tester.enterText(find.byType(TextField), InMemoryBackend.goodCode);
    await settle(tester);
    await typeInto(tester, 'profile-name', 'Dana Rao');
    await tapText(tester, 'Offer rides');
    await tapText(tester, 'Continue');
    expect(find.text('Hi, Dana'), findsOneWidget);

    // Everything is still to do, and home says so.
    expect(find.text('Set up your commute'), findsOneWidget);
    expect(find.text('Add your vehicle'), findsOneWidget);

    // Add the vehicle from the nudge.
    await tapText(tester, 'Add your vehicle');
    await typeInto(tester, 'vehicle-make', 'Maruti Suzuki');
    await typeInto(tester, 'vehicle-model', 'Swift');
    await typeInto(tester, 'vehicle-registration', 'ka01ab1234');
    await tapKey(tester, 'vehicle-accept-rules');
    await tapButton(tester, 'Add vehicle');
    expect(vehicles.vehicles.single.registrationNumber, 'KA01AB1234');
    expect(find.text('Hi, Dana'), findsOneWidget);
    expect(find.text('Add your vehicle'), findsNothing);
    expect(find.text('Set up your commute'), findsOneWidget,
        reason: 'one nudge done, the other is not');

    // Set up the morning commute from the other nudge.
    await tapText(tester, 'Set up your commute');
    await tapButton(tester, 'Set up morning commute');
    await tester.tap(find.byKey(const Key('commute-zone')));
    await settle(tester, milliseconds: 400);
    await tester.tap(find.text('Indiranagar').last);
    await settle(tester, milliseconds: 400);
    await tapButton(tester, 'Save commute');
    expect(commute.prefs.single.zoneName, 'Indiranagar');
    expect(
        find.text('Indiranagar to Head Office · about 5.0 km'), findsOneWidget);
    expect(find.text('Not set up yet.'), findsOneWidget,
        reason: 'the evening commute is still open');

    await tester.pageBack();
    await settle(tester);
    expect(find.text('Hi, Dana'), findsOneWidget);
    expect(find.text('Set up your commute'), findsNothing);
    expect(find.text('Add an emergency contact'), findsOneWidget,
        reason: 'unrelated, still outstanding');

    // Add a photo from the profile.
    await tester.tap(find.byType(AppAvatar));
    await settle(tester);
    await tapText(tester, 'Edit profile');
    await tapText(tester, 'Add photo');
    await tapText(tester, 'Choose from gallery');
    expect(backend.events, contains('uploadPhoto'));
    expect(find.text('Change photo'), findsOneWidget);

    // Leaving works as before.
    await tester.pageBack();
    await settle(tester);
    await tapText(tester, 'Sign out');
    expect(find.text('Welcome back'), findsOneWidget);
  });
}
