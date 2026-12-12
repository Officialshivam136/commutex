import 'dart:async';

import 'package:commutex/app/app.dart';
import 'package:commutex/app/app_router.dart';
import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/providers.dart';
import 'package:commutex/features/auth/domain/auth_repository.dart';
import 'package:commutex/features/auth/presentation/session_controller.dart';
import 'package:commutex/features/commute/domain/commute_repository.dart';
import 'package:commutex/features/commute/presentation/commute_providers.dart';
import 'package:commutex/features/company/domain/company_repository.dart';
import 'package:commutex/features/company/presentation/company_providers.dart';
import 'package:commutex/features/profile/domain/photo_picker.dart';
import 'package:commutex/features/profile/domain/user_repository.dart';
import 'package:commutex/features/profile/presentation/photo_providers.dart';
import 'package:commutex/features/notifications/domain/notification_repository.dart';
import 'package:commutex/features/notifications/presentation/notification_providers.dart';
import 'package:commutex/features/live_location/domain/location_repository.dart';
import 'package:commutex/features/live_location/presentation/location_providers.dart';
import 'package:commutex/features/push/domain/push_service.dart';
import 'package:commutex/features/push/data/device_repository.dart';
import 'package:commutex/features/push/presentation/push_providers.dart';
import 'package:commutex/features/rides/domain/ride_repository.dart';
import 'package:commutex/features/schedules/domain/schedule_repository.dart';
import 'package:commutex/features/schedules/presentation/schedule_providers.dart';
import 'package:commutex/features/rides/presentation/ride_providers.dart';
import 'package:commutex/features/safety/domain/safety_repository.dart';
import 'package:commutex/features/safety/presentation/safety_providers.dart';
import 'package:commutex/features/vehicles/domain/vehicle_repository.dart';
import 'package:commutex/features/vehicles/presentation/vehicle_providers.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_notifications.dart';
import 'fake_rides.dart';
import 'fake_safety.dart';
import 'fakes.dart';

/// Lets animations and async work finish without waiting for endless ones (spinners) to stop.
Future<void> settle(WidgetTester tester, {int milliseconds = 800}) async {
  await tester.pump();
  for (var i = 0; i < milliseconds ~/ 50; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

/// Mounts the real app (router, screens, session controller) on a phone-sized surface, with the
/// repositories replaced by fakes so no network is involved. Vehicles, commute, company and photos
/// default to empty fakes, so a test only supplies the ones it cares about.
Future<ProviderContainer> pumpApp(
  WidgetTester tester, {
  required AuthRepository auth,
  required UserRepository users,
  VehicleRepository? vehicles,
  CommuteRepository? commute,
  CompanyRepository? company,
  RideRepository? rides,
  NotificationRepository? notifications,
  SafetyRepository? safety,
  ScheduleRepository? schedules,
  LocationRepository? locations,
  LocationSource? locationSource,
  PushService? push,
  DeviceRepository? devices,
  PhoneDialer? dialer,
  Copier? clipboard,
  PhotoPicker? photos,
  TimeChooser? timeChooser,
  bool onboardingSeen = true,
  Size size = const Size(390, 844),
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);

  SharedPreferences.setMockInitialValues(
      {if (onboardingSeen) 'onboarding_seen': true});
  final prefs = await SharedPreferences.getInstance();

  final container = ProviderContainer(overrides: [
    sharedPreferencesProvider.overrideWithValue(prefs),
    authRepositoryProvider.overrideWithValue(auth),
    userRepositoryProvider.overrideWithValue(users),
    vehicleRepositoryProvider
        .overrideWithValue(vehicles ?? FakeVehicleRepository()),
    commuteRepositoryProvider
        .overrideWithValue(commute ?? FakeCommuteRepository()),
    companyRepositoryProvider
        .overrideWithValue(company ?? FakeCompanyRepository()),
    rideRepositoryProvider.overrideWithValue(rides ?? FakeRideRepository()),
    notificationRepositoryProvider
        .overrideWithValue(notifications ?? FakeNotificationRepository()),
    safetyRepositoryProvider
        .overrideWithValue(safety ?? FakeSafetyRepository()),
    if (schedules != null)
      scheduleRepositoryProvider.overrideWithValue(schedules),
    if (locations != null)
      locationRepositoryProvider.overrideWithValue(locations),
    if (locationSource != null)
      locationSourceProvider.overrideWithValue(locationSource),
    if (push != null) pushServiceProvider.overrideWithValue(push),
    if (devices != null) deviceRepositoryProvider.overrideWithValue(devices),
    phoneDialerProvider.overrideWithValue(dialer ?? (_) async => true),
    clipboardProvider.overrideWithValue(clipboard ?? (_) async {}),
    photoPickerProvider.overrideWithValue(photos ?? FakePhotoPicker()),
    if (timeChooser != null) timeChooserProvider.overrideWithValue(timeChooser),
  ]);
  addTearDown(container.dispose);

  await tester.pumpWidget(
    UncontrolledProviderScope(
        container: container, child: const CommuteXApp(brandFont: false)),
  );
  await settle(tester);
  return container;
}

/// Types into the field with the given key, then closes the keyboard focus.
Future<void> typeInto(WidgetTester tester, String key, String text) async {
  final finder = find.byKey(Key(key));
  await tester.ensureVisible(finder);
  await tester.enterText(finder, text);
  // A focused field scrolls its caret into view with a short animation; let it finish.
  await tester.pump(const Duration(milliseconds: 250));
}

/// What the text field with this key currently holds. (Finding by text is ambiguous when a hint
/// repeats the typed value.)
String fieldText(WidgetTester tester, String key) =>
    tester.widget<TextField>(find.byKey(Key(key))).controller!.text;

Future<void> tapText(WidgetTester tester, String text) async {
  final finder = find.text(text);
  await tester.ensureVisible(finder.first);
  await tester.pump(const Duration(milliseconds: 250));
  await tester.tap(finder.first);
  await settle(tester, milliseconds: 400);
}

/// Goes to [location] the way a tap would: pushed on top of the current screen, so "back" and
/// "save, then return" behave as they do for a person.
Future<void> openRoute(
    WidgetTester tester, ProviderContainer container, String location) async {
  unawaited(container.read(routerProvider).push<void>(location));
  await settle(tester);
}

/// Taps the design-system button with this label (the label may also appear elsewhere, e.g. as a title).
Future<void> tapButton(WidgetTester tester, String label) async {
  final finder = find.widgetWithText(AppButton, label);
  await tester.ensureVisible(finder);
  await tester.pump(const Duration(milliseconds: 250));
  await tester.tap(finder);
  await settle(tester, milliseconds: 400);
}

/// Taps the control with this tooltip (icon buttons have no text to find them by).
Future<void> tapTooltip(WidgetTester tester, String tooltip) async {
  final finder = find.byTooltip(tooltip);
  await tester.ensureVisible(finder);
  await tester.pump(const Duration(milliseconds: 250));
  await tester.tap(finder);
  await settle(tester, milliseconds: 400);
}

/// Taps the widget with the given key (scrolling it into view first).
Future<void> tapKey(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await tester.ensureVisible(finder);
  await tester.pump(const Duration(milliseconds: 250));
  await tester.tap(finder);
  await settle(tester, milliseconds: 400);
}

SessionState sessionOf(ProviderContainer c) =>
    c.read(sessionControllerProvider);
