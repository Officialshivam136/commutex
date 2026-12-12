// A live end-to-end test: the real app on a real (emulated) Android device, talking to a real running CommuteX API.
// Coworkers are played through the API by `Coworker`, so every scenario has two sides.
//
// Run (see tools/run-live-test.mjs, which also prepares the emulator):
//   flutter drive --driver test_driver/integration_test.dart --target integration_test/live_test.dart \
//     -d emulator-5554 --dart-define=API_BASE_URL=http://10.0.2.2:4000
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:commutex/app/app.dart';
import 'package:commutex/app/app_router.dart';
import 'package:commutex/app/routes.dart';
import 'package:commutex/core/design_system/design_system.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/core/providers.dart';
import 'package:commutex/features/push/data/firebase_push_service.dart';
import 'package:commutex/features/push/presentation/push_providers.dart';
import 'package:commutex/features/rides/domain/ride.dart'
    show inIndia, istInstant;
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The server as the emulator sees the computer it runs on.
const _api = String.fromEnvironment('API_BASE_URL',
    defaultValue: 'http://10.0.2.2:4000');
const _password = 'Demo-Commute-2026';
const _marker = 'LIVE-TEST';

/// Run only some scenarios: --dart-define=ONLY=3,4
const _only = String.fromEnvironment('ONLY');
bool _on(String n) => _only.isEmpty || _only.split(',').contains(n);

final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

// ---------------------------------------------------------------------------------------------------------------------
// A coworker, played over the API (cookie session, like the app).

class Coworker {
  Coworker(this.email);

  final String email;
  final _http = HttpClient();
  String? _cookie;
  late Map<String, dynamic> me;

  Future<dynamic> _call(String method, String path, [Object? body]) async {
    final req = await _http.openUrl(method, Uri.parse('$_api/api$path'));
    req.headers.set('X-Requested-With', 'commutex');
    req.headers.set('Content-Type', 'application/json');
    if (_cookie != null) req.headers.set('Cookie', _cookie!);
    if (body != null) req.add(utf8.encode(jsonEncode(body)));
    final res = await req.close();
    final text = await res.transform(utf8.decoder).join();
    final set = res.headers[HttpHeaders.setCookieHeader];
    if (set != null) {
      final c = set
          .map((s) => s.split(';').first)
          .where((s) => s.startsWith('cx_session='))
          .toList();
      if (c.isNotEmpty) _cookie = c.first;
    }
    final json = text.isEmpty ? null : jsonDecode(text);
    if (res.statusCode >= 400) {
      throw StateError('$method $path as $email -> ${res.statusCode} $text');
    }
    return json;
  }

  Future<dynamic> get(String p) => _call('GET', p);
  Future<dynamic> post(String p, [Object? b]) => _call('POST', p, b ?? {});
  Future<dynamic> put(String p, Object b) => _call('PUT', p, b);

  /// A brand-new coworker (real sign-up, code from the development inbox, profile, a car), so scenarios never collide with
  /// the sample data.
  static Future<Coworker> create(String email, String name) async {
    final c = Coworker(email);
    await c.post('/auth/register', {'email': email, 'password': _password});
    await c.post('/auth/verify-email',
        {'email': email, 'code': await emailCodeFor(email)});
    final r = await c._call('PATCH', '/me', {
      'fullName': name,
      'commuteMode': 'BOTH',
      'phone': '+919800000002',
      'emergencyContact': {'name': 'Next Kin', 'phone': '9811111111'}
    });
    c.me = (r as Map<String, dynamic>)['user'] as Map<String, dynamic>;
    await c.post('/vehicles', {
      'category': 'CAR',
      'make': 'Tata',
      'model': 'Nexon',
      'color': 'Blue',
      'registrationNumber': 'KA09HX${1000 + Random().nextInt(8999)}',
      'passengerCapacity': 3,
      'acceptSafetyRules': true
    });
    return c;
  }

  static Future<Coworker> signIn(String email) async {
    final c = Coworker(email);
    final r =
        await c.post('/auth/login', {'email': email, 'password': _password})
            as Map<String, dynamic>;
    c.me = r['user'] as Map<String, dynamic>;
    return c;
  }

  Future<Map<String, dynamic>> company() async =>
      await get('/company') as Map<String, dynamic>;

  /// Offers a ride (evening, so it never collides with the sample morning rides) and returns it.
  Future<Map<String, dynamic>> offerRide(
      {required DateTime departure,
      List<String> areaNames = const ['Indiranagar', 'Koramangala'],
      int seats = 2}) async {
    final co = await company();
    final vehicles =
        (await get('/vehicles') as List).cast<Map<String, dynamic>>();
    final eligible =
        vehicles.where((v) => v['eligibleForRides'] == true).toList();
    final vehicle = eligible.firstWhere((v) => v['category'] == 'CAR',
        orElse: () => eligible.first);
    final capacity = (vehicle['passengerCapacity'] as num).toInt();
    final zones = [
      for (final z in (co['pickupZones'] as List).cast<Map<String, dynamic>>())
        if (areaNames.contains(z['name'])) z['id']
    ];
    final r = await post('/rides', {
      'direction': 'EVENING',
      'officeId': (co['offices'] as List).first['id'],
      'vehicleId': vehicle['id'],
      'departureAt': departure.toUtc().toIso8601String(),
      'seats': vehicle['category'] == 'CAR'
          ? (seats < capacity ? seats : capacity)
          : 1,
      'zoneIds': zones,
      'notes': _marker,
    });
    return r as Map<String, dynamic>;
  }

  /// Cancels every ride this coworker offered for these tests, so runs never collide.
  Future<void> cleanUp() async {
    final mine = (await get('/rides/mine?scope=upcoming') as List)
        .cast<Map<String, dynamic>>();
    for (final r in mine) {
      if (r['notes'] == _marker) await post('/rides/${r['id']}/cancel', {});
    }
    for (final s
        in (await get('/schedules') as List).cast<Map<String, dynamic>>()) {
      await _call('DELETE', '/schedules/${s['id']}');
    }
  }

  Future<void> acceptFirstRequest(String rideId, {bool accept = true}) async {
    final ride = await get('/rides/$rideId') as Map<String, dynamic>;
    final req = (ride['requests'] as List)
        .cast<Map<String, dynamic>>()
        .firstWhere((b) => b['status'] == 'REQUESTED');
    await post('/bookings/${req['id']}/respond', {'accept': accept});
  }
}

Future<String> emailCodeFor(String email) async {
  final c = HttpClient();
  final req = await c.getUrl(Uri.parse(
      '$_api/api/dev/outbox?email=${Uri.encodeQueryComponent(email)}'));
  final res = await req.close();
  final body = jsonDecode(await res.transform(utf8.decoder).join())
      as Map<String, dynamic>;
  return body['code'] as String;
}

DateTime inTwoDays({int hour = 18, int minute = 35, int days = 2}) {
  final t = inIndia(DateTime.now());
  return istInstant(t.year, t.month, t.day + days, hour * 60 + minute);
}

// ---------------------------------------------------------------------------------------------------------------------
// Driving the app.

String visibleText() {
  final out = <String>[];
  for (final e in find.byType(Text).evaluate()) {
    final d = (e.widget as Text).data;
    if (d != null && d.trim().isNotEmpty) out.add(d.trim());
  }
  return out.take(40).join(' | ');
}

Future<void> waitFor(WidgetTester t, Finder f,
    {Duration timeout = const Duration(seconds: 30), String? what}) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await t.pump(const Duration(milliseconds: 150));
    if (f.evaluate().isNotEmpty) return;
  }
  try {
    await binding
        .takeScreenshot('FAIL-${DateTime.now().millisecondsSinceEpoch}');
  } catch (_) {
    /* best effort: a picture of what the screen really showed */
  }
  throw TestFailure(
      'Timed out waiting for ${what ?? f.describeMatch(Plurality.one)}.\nOn screen: ${visibleText()}');
}

Future<void> gone(WidgetTester t, Finder f,
    {Duration timeout = const Duration(seconds: 20), String? what}) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await t.pump(const Duration(milliseconds: 150));
    if (f.evaluate().isEmpty) return;
  }
  throw TestFailure(
      '${what ?? f.describeMatch(Plurality.one)} is still there.\nOn screen: ${visibleText()}');
}

Future<void> tap(WidgetTester t, Finder f, {String? what}) async {
  // Controls far down a long form are not built until scrolled to: look for a moment, then scroll.
  final soon = DateTime.now().add(const Duration(seconds: 2));
  while (f.evaluate().isEmpty && DateTime.now().isBefore(soon)) {
    await t.pump(const Duration(milliseconds: 150));
  }
  // Scroll the way a thumb does: drag the form upwards until the control is built.
  final vertical = find.byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down);
  for (var i = 0;
      i < 25 && f.evaluate().isEmpty && vertical.evaluate().isNotEmpty;
      i++) {
    await t.drag(vertical.first, const Offset(0, -450), warnIfMissed: false);
    await t.pump(const Duration(milliseconds: 350));
  }
  await waitFor(t, f, what: what);
  await t.ensureVisible(f.first);
  await t.pump(const Duration(milliseconds: 300));
  await t.tap(f.first);
  await t.pump(const Duration(milliseconds: 600));
}

Future<void> tapText(WidgetTester t, String text) =>
    tap(t, find.text(text), what: 'the "$text" button or label');
Future<void> tapKey(WidgetTester t, String key) =>
    tap(t, find.byKey(Key(key)), what: 'the "$key" control');

Finder keyStarting(String prefix) => find.byWidgetPredicate(
    (w) =>
        w.key is ValueKey<String> &&
        (w.key! as ValueKey<String>).value.startsWith(prefix),
    description: 'key starting "$prefix"');

Future<void> typeInto(WidgetTester t, String key, String text) async {
  final f = find.byKey(Key(key));
  await waitFor(t, f, what: 'the "$key" field');
  await t.ensureVisible(f);
  // Tap first, as a person does: it gives the field its keyboard connection (typing into an unfocused field is dropped).
  await t.tap(f);
  await t.pump(const Duration(milliseconds: 600));
  // The keyboard resizes the screen and the field may have scrolled: find it again before typing.
  await waitFor(t, f, what: 'the "$key" field after the keyboard opened');
  await t.ensureVisible(f);
  await t.pump(const Duration(milliseconds: 200));
  await t.enterText(f, text);
  await t.pump(const Duration(milliseconds: 300));
}

Future<void> shot(WidgetTester t, String name) async {
  await t.pump(const Duration(milliseconds: 500));
  await binding.takeScreenshot(name);
}

Future<ProviderContainer> launch(WidgetTester t,
    {bool onboardingSeen = true}) async {
  await binding.convertFlutterSurfaceToImage();
  await SecureTokenStorage().clear();
  final prefs = await SharedPreferences.getInstance();
  await prefs.clear();
  if (onboardingSeen) await prefs.setBool('onboarding_seen', true);
  await t.pumpWidget(ProviderScope(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      // The same wiring as main(): no Firebase config here, so push switches itself off. This proves that is harmless.
      pushServiceProvider.overrideWithValue(FirebasePushService()),
    ],
    child: const CommuteXApp(),
  ));
  await t.pump(const Duration(seconds: 1));
  return ProviderScope.containerOf(t.element(find.byType(CommuteXApp)));
}

Future<void> signIn(WidgetTester t, String email,
    {String password = _password}) async {
  await typeInto(t, 'login-email', email);
  await typeInto(t, 'login-password', password);
  await tapText(t, 'Sign in');
  await waitFor(t, find.textContaining('Hi, '),
      what: 'the home screen after signing in');
}

void open(WidgetTester t, ProviderContainer c, String route) {
  unawaited(c.read(routerProvider).push<void>(route));
}

String rideRoute(String id) =>
    Uri(path: Routes.ride, queryParameters: {'id': id}).toString();

Future<void> openHome(WidgetTester t, ProviderContainer c) async {
  c.read(routerProvider).go(Routes.home);
  await t.pump(const Duration(seconds: 1));
}

// ---------------------------------------------------------------------------------------------------------------------

void main() {
  // Flutter's test framework answers every HTTP request with a fake 400. This test must reach the real server, for the
  // coworker helper and for the app's own network client alike.
  // (Initialise the framework first: it installs the fake client when it starts.)
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  HttpOverrides.global = null;
  // The scenarios build their rides relative to the real current time.
  final stamp = DateTime.now().millisecondsSinceEpoch;
  final newEmail = 'live.$stamp@acme.test';
  const newPassword = 'Live-Test-Pass-2026!';
  late Coworker rahul;
  late Coworker ananya;
  late Coworker priyaApi;
  late Coworker meeraApi;
  late Coworker pax;
  var ready = false;

  setUpAll(() async {
    rahul =
        await Coworker.create('live.alpha.$stamp@acme.test', 'Helper Alpha');
    ananya =
        await Coworker.create('live.bravo.$stamp@acme.test', 'Helper Bravo');
    pax = await Coworker.create('live.pax.$stamp@acme.test', 'Helper Charlie');
    priyaApi = await Coworker.signIn('priya@acme.test');
    meeraApi = await Coworker.signIn('meera@acme.test');
    for (final c in [rahul, ananya, priyaApi]) {
      await c.cleanUp();
    }
    ready = true;
  });

  tearDownAll(() async {
    if (!ready) return;
    await priyaApi._call('PATCH', '/me',
        {'designation': 'Senior Engineer', 'emergencyContact': null});
    for (final c in [rahul, ananya, priyaApi]) {
      await c.cleanUp();
    }
  });

  testWidgets(
      '1. a new employee: intro, sign-up, email code, profile, commute, vehicle, account, deletion grace',
      (t) async {
    if (!_on('1')) return;
    final c = await launch(t, onboardingSeen: false);
    await waitFor(
        t, find.text('Your daily commute, shared with trusted coworkers'));
    await shot(t, '01-intro');
    await tapText(t, 'Skip');
    await tapText(t, 'Create account');
    await shot(t, '02-register');

    await typeInto(t, 'register-email', newEmail);
    await typeInto(t, 'register-password', newPassword);
    await tapText(t, 'Create account');
    await waitFor(t, find.text('Check your email'));
    await shot(t, '03-check-your-email');

    // A wrong code is refused; the right one (read from the server's development inbox) lets us in.
    await t.enterText(find.byType(TextField), '000000');
    await waitFor(t, find.textContaining("That code isn't right"));
    await t.tap(find.byType(TextField));
    await t.pump(const Duration(milliseconds: 600));
    await t.enterText(find.byType(TextField), await emailCodeFor(newEmail));
    await waitFor(t, find.text("Let's set up your profile"));
    await shot(t, '04-profile-setup');

    await typeInto(t, 'profile-name', 'Live Tester');
    await typeInto(t, 'profile-designation', 'QA Engineer');
    await tapText(t, 'Both');
    await tapText(t, 'Continue');
    await waitFor(t, find.text('Hi, Live'));
    await shot(t, '05-home-new-user');

    // Set up the morning commute from the nudge.
    await tapText(t, 'Set up your commute');
    await tapText(t, 'Set up morning commute');
    await tapKey(t, 'commute-zone');
    await tapText(t, 'Indiranagar');
    await tapText(t, 'Save commute');
    await waitFor(t, find.textContaining('Indiranagar'));
    await shot(t, '06-commute-saved');

    // Add a car.
    await openHome(t, c);
    open(t, c, Routes.vehicleNew);
    await typeInto(t, 'vehicle-make', 'Tata');
    await typeInto(t, 'vehicle-model', 'Tiago');
    await typeInto(
        t, 'vehicle-registration', 'KA05LV${1000 + Random().nextInt(8999)}');
    await tapKey(t, 'vehicle-accept-rules');
    await shot(t, '07-vehicle-form');
    await tapText(t, 'Add vehicle');
    await t.pump(const Duration(seconds: 2));
    open(t, c, Routes.vehicles);
    await waitFor(t, find.textContaining('Tiago'));
    await shot(t, '08-vehicle-added');

    // The account page tells the truth, then deletion has a grace period and can be undone.
    await openHome(t, c);
    open(t, c, Routes.account);
    await waitFor(t, find.text('Work email verified'));
    expect(find.textContaining('Approved by'), findsOneWidget);
    await shot(t, '09-account');
    await tapText(t, 'Delete my account');
    await typeInto(t, 'delete-password', newPassword);
    await shot(t, '10-delete-account');
    await tap(
        t,
        find
                .widgetWithText(FilledButton, 'Delete my account')
                .evaluate()
                .isNotEmpty
            ? find.widgetWithText(FilledButton, 'Delete my account')
            : find.text('Delete my account').last);
    // Deleting signs this phone out at once, and says when everything will be deleted.
    await waitFor(t, find.textContaining('will be deleted on'));
    await shot(t, '11-signed-out-deletion-scheduled');
    // Signing in during the grace period offers a way back.
    await typeInto(t, 'login-email', newEmail);
    await typeInto(t, 'login-password', newPassword);
    await tapText(t, 'Sign in');
    await waitFor(t, find.text('Keep my account'));
    await shot(t, '12-deletion-pending');
    await tapText(t, 'Keep my account');
    await waitFor(t, find.text('Hi, Live'));
    await shot(t, '13-account-kept');

    // Sign out and back in.
    await tap(t, find.byType(AppAvatar), what: 'the account avatar');
    await tapText(t, 'Sign out');
    await waitFor(t, find.text('Welcome back'));
    await signIn(t, newEmail, password: newPassword);
    await shot(t, '14-signed-back-in');
  });

  testWidgets(
      '2. a rider: find a ride, ask for a seat, driver accepts, notification, give the seat up',
      (t) async {
    if (!_on('2')) return;
    final ride = await rahul.offerRide(departure: inTwoDays());
    final id = ride['id'] as String;
    final c = await launch(t);
    await signIn(t, 'meera@acme.test');
    await shot(t, '20-rider-home');

    await tapText(t, 'Rides');
    await waitFor(t, find.text('Find'));
    await waitFor(t, find.textContaining('seat'),
        what: 'ride cards with free seats');
    await shot(t, '21-find-rides');

    open(t, c, rideRoute(id));
    await waitFor(t, find.byKey(const Key('ask-seat')));
    await shot(t, '22-ride-detail');
    await tapText(t, 'Koramangala');
    await tapKey(t, 'ask-seat');
    await waitFor(t, find.byKey(const Key('cancel-booking')));
    await shot(t, '23-request-sent');
    final trips = (await meeraApi.get('/trips?scope=upcoming') as List)
        .cast<Map<String, dynamic>>();
    expect(
        trips.where((x) =>
            (x['ride'] as Map)['id'] == id &&
            (x['booking'] as Map)['status'] == 'REQUESTED'),
        isNotEmpty,
        reason: 'the server holds the request');

    // The driver says yes; the rider is told in the app.
    await rahul.acceptFirstRequest(id);
    await openHome(t, c);
    await tapKey(t, 'open-notifications');
    await waitFor(t, find.textContaining('confirmed'));
    await shot(t, '24-notification-seat-confirmed');
    await tapKey(t, 'mark-all-read');
    await t.pump(const Duration(seconds: 1));
    await shot(t, '25-notifications-read');

    open(t, c, rideRoute(id));
    await waitFor(t, find.byKey(const Key('cancel-booking')));
    await shot(t, '26-seat-confirmed');
    await tapKey(t, 'cancel-booking');
    await tapKey(t, 'confirm-yes');
    await waitFor(t, find.byKey(const Key('ask-seat')));
    final after = (await meeraApi.get('/trips?scope=upcoming') as List)
        .cast<Map<String, dynamic>>();
    expect(
        after.where((x) =>
            (x['ride'] as Map)['id'] == id &&
            ['REQUESTED', 'CONFIRMED']
                .contains((x['booking'] as Map)['status'])),
        isEmpty);
    await shot(t, '27-seat-given-up');
  });

  testWidgets(
      '3. a driver: offer a ride, answer requests (accept and decline), cancel it, then a weekly ride',
      (t) async {
    if (!_on('3')) return;
    final c = await launch(t);
    await signIn(t, 'priya@acme.test');

    await tapText(t, 'Rides');
    await tapText(t, 'I drive');
    await shot(t, '30-driver-rides');
    await tapKey(t, 'offer-ride');
    await waitFor(t, find.byKey(const Key('offer-direction')),
        what: 'the top of the offer form');
    await tapText(t, 'Evening');
    await tapKey(t, 'offer-day-3');
    await tapText(t, 'Indiranagar');
    await typeInto(t, 'offer-notes', _marker);
    await shot(t, '31-offer-form');
    expect(
        t
            .widget<TextField>(find.byKey(const Key('offer-notes')))
            .controller!
            .text,
        _marker,
        reason: 'the note field holds what was typed');
    await tapKey(t, 'offer-submit');
    // The ride page for the driver has a Cancel button; the form does not.
    await waitFor(t, find.byKey(const Key('cancel-ride')),
        what: 'the ride page after offering');
    await shot(t, '32-ride-offered');
    final mine = (await priyaApi.get('/rides/mine?scope=upcoming') as List)
        .cast<Map<String, dynamic>>();
    final evening = mine.where((r) => r['direction'] == 'EVENING').toList();
    expect(evening, isNotEmpty, reason: 'the ride the app just created');
    final ride = evening.last;
    expect(ride['notes'], _marker,
        reason: 'the note typed in the form was saved with the ride');
    final id = ride['id'] as String;

    // Two coworkers ask; the driver accepts one and declines the other.
    await meeraApi.post('/rides/$id/requests',
        {'zoneId': ((ride['areas'] as List).first as Map)['id']});
    await pax.post('/rides/$id/requests',
        {'zoneId': ((ride['areas'] as List).first as Map)['id']});
    // The page is still open; it notices the new requests by itself (it checks every few seconds).
    await waitFor(t, keyStarting('accept-'),
        timeout: const Duration(seconds: 40),
        what: 'the seat requests to appear without leaving the page');
    await shot(t, '33-requests-waiting');
    await tap(t, keyStarting('accept-'));
    await waitFor(t, keyStarting('decline-'));
    await tap(t, keyStarting('decline-'));
    await t.pump(const Duration(seconds: 1));
    await shot(t, '34-requests-answered');
    final answered = await priyaApi.get('/rides/$id') as Map<String, dynamic>;
    final statuses =
        (answered['requests'] as List).map((b) => (b as Map)['status']).toSet();
    expect(statuses, containsAll(['CONFIRMED', 'DECLINED']));

    // Cancelling tells the rider with the confirmed seat.
    await tapKey(t, 'cancel-ride');
    await typeInto(t, 'cancel-reason', 'Live test cleanup');
    await tapKey(t, 'confirm-yes');
    await t.pump(const Duration(seconds: 2));
    final cancelled = await priyaApi.get('/rides/$id') as Map<String, dynamic>;
    expect(cancelled['state'], 'CANCELLED');
    await shot(t, '35-ride-cancelled');
    final meeraInbox =
        await meeraApi.get('/notifications') as Map<String, dynamic>;
    expect(
        (meeraInbox['items'] as List)
            .any((n) => (n as Map)['type'] == 'RIDE_CANCELLED'),
        isTrue,
        reason: 'the rider was told');

    // A weekly ride: create, pause, resume, skip a day, stop.
    await openHome(t, c);
    await tapText(t, 'Rides');
    await tapText(t, 'I drive');
    await tapKey(t, 'offer-ride');
    await waitFor(t, find.byKey(const Key('offer-weekly')));
    await tapText(t, 'Evening');
    await tapKey(t, 'offer-weekly');
    await tapText(t, 'Indiranagar');
    await shot(t, '36-weekly-form');
    await tapKey(t, 'offer-submit');
    await waitFor(t, find.text('Weekly rides'));
    await shot(t, '37-weekly-listed');
    await tap(t, keyStarting('schedule-toggle-'));
    await waitFor(t, find.text('Paused'));
    await shot(t, '38-weekly-paused');
    await tap(t, keyStarting('schedule-toggle-'));
    await waitFor(t, find.text('Weekly'));
    await tap(t, keyStarting('schedule-skip-'));
    await waitFor(t, find.text('Which day are you not going?'));
    await shot(t, '39-skip-a-day');
    await tap(t, keyStarting('skip-'));
    await waitFor(t, find.textContaining('Skipping:'));
    await tap(t, keyStarting('schedule-stop-'));
    await tapKey(t, 'confirm-stop-weekly');
    await gone(t, find.text('Weekly rides'));
    await shot(t, '40-weekly-stopped');
  });

  testWidgets(
      '4. live location: switch on, the position reaches the other person, theirs reaches us, stop deletes it',
      (t) async {
    if (!_on('4')) return;
    // A ride that leaves in 14 minutes, inside the sharing window (30 minutes before departure).
    final ride = await ananya.offerRide(
        departure: DateTime.now().add(const Duration(minutes: 14)));
    final id = ride['id'] as String;
    final zone = ((ride['areas'] as List).first as Map)['id'];
    await meeraApi.post('/rides/$id/requests', {'zoneId': zone});
    await ananya.acceptFirstRequest(id);

    final c = await launch(t);
    await signIn(t, 'meera@acme.test');
    open(t, c, rideRoute(id));
    await waitFor(t, find.byKey(const Key('live-location')));
    await shot(t, '50-live-location-off');
    expect(find.byKey(const Key('sharing-status')), findsNothing,
        reason: 'nothing is shared until switched on');
    expect(((await ananya.get('/rides/$id/locations')) as List), isEmpty);

    await tapKey(t, 'start-sharing');
    await waitFor(t, find.byKey(const Key('sharing-status')),
        what:
            'sharing to start (is the location permission granted to the app?)');
    await shot(t, '51-sharing');

    // The emulator's GPS was set to Indiranagar, Bengaluru before the run.
    List shared = [];
    for (var i = 0; i < 40 && shared.isEmpty; i++) {
      await t.pump(const Duration(seconds: 1));
      shared = await ananya.get('/rides/$id/locations') as List;
    }
    expect(shared, isNotEmpty, reason: 'the other person can see the position');
    final mine = shared.cast<Map<String, dynamic>>().first;
    expect(mine['name'], 'Meera Pillai');
    expect((mine['lat'] as num).toDouble(), closeTo(12.9784, 0.05));
    expect((mine['lng'] as num).toDouble(), closeTo(77.6408, 0.05));

    // The other person shares too; it shows up on our screen within the refresh interval.
    await ananya.put('/rides/$id/location',
        {'lat': 12.9352, 'lng': 77.6245, 'accuracyM': 10});
    await waitFor(t, keyStarting('location-'),
        timeout: const Duration(seconds: 45),
        what: "the driver's shared position");
    expect(find.text('Helper Bravo'), findsWidgets);
    await shot(t, '52-driver-position-shown');

    await tapKey(t, 'stop-sharing');
    await waitFor(t, find.byKey(const Key('start-sharing')));
    await t.pump(const Duration(seconds: 2));
    final left = (await ananya.get('/rides/$id/locations') as List)
        .cast<Map<String, dynamic>>();
    expect(left.where((l) => l['name'] == 'Meera Pillai'), isEmpty,
        reason: 'stopping deletes the saved position');
    await shot(t, '53-sharing-stopped');
  });

  testWidgets('5. safety: emergency page, report, my reports, block, unblock',
      (t) async {
    if (!_on('5')) return;
    final ride = await rahul.offerRide(
        departure: inTwoDays(hour: 19, minute: 5, days: 4));
    final id = ride['id'] as String;
    await meeraApi.post('/rides/$id/requests',
        {'zoneId': ((ride['areas'] as List).first as Map)['id']});
    await rahul.acceptFirstRequest(id);

    final c = await launch(t);
    await signIn(t, 'meera@acme.test');
    open(t, c, Routes.emergency);
    await waitFor(t, find.byKey(const Key('call-112')));
    await shot(t, '60-emergency');
    expect(find.textContaining('cannot send help'), findsWidgets,
        reason: 'the app never claims an emergency response team');
    c.read(routerProvider).pop();
    await t.pump(const Duration(seconds: 1));

    open(t, c, rideRoute(id));
    await waitFor(t, find.byKey(const Key('ride-safety')));
    await tap(t, keyStarting('report-'));
    await typeInto(t, 'report-details',
        'Live test: driver was fine, this is only a test report.');
    await shot(t, '61-report-dialog');
    await tapKey(t, 'send-report');
    await t.pump(const Duration(seconds: 2));
    final reports = await meeraApi.get('/reports/mine') as List;
    expect(
        reports.any(
            (r) => (r as Map)['details'].toString().startsWith('Live test')),
        isTrue);

    open(t, c, Routes.safety);
    await waitFor(t, find.textContaining('Live test'));
    await shot(t, '62-my-reports');
    c.read(routerProvider).pop();
    await t.pump(const Duration(seconds: 1));

    await waitFor(t, keyStarting('block-'));
    await tap(t, keyStarting('block-'));
    await tapKey(t, 'confirm-block');
    await t.pump(const Duration(seconds: 2));
    expect((await meeraApi.get('/blocks') as List), isNotEmpty);
    open(t, c, Routes.safety);
    await waitFor(t, keyStarting('unblock-'));
    await shot(t, '63-blocked-people');
    await tap(t, keyStarting('unblock-'));
    await gone(t, keyStarting('unblock-'));
    expect((await meeraApi.get('/blocks') as List), isEmpty);
    await shot(t, '64-unblocked');
  });

  testWidgets(
      '6. account: edit profile and emergency contact, push is off without Firebase, sign out and in again',
      (t) async {
    if (!_on('6')) return;
    final c = await launch(t);
    await signIn(t, 'priya@acme.test');
    await tap(t, find.byType(AppAvatar), what: 'the account avatar');
    await tapText(t, 'Edit profile');
    await typeInto(t, 'profile-designation', 'Principal Engineer');
    expect(
        t
            .widget<TextField>(find.byKey(const Key('profile-designation')))
            .controller!
            .text,
        'Principal Engineer',
        reason: 'the field holds what was typed');
    await typeInto(t, 'profile-contact-name', 'Asha Sharma');
    await typeInto(t, 'profile-contact-phone', '9812345678');
    await shot(t, '70-edit-profile');
    await tapText(t, 'Save changes');
    String? saved;
    for (var i = 0; i < 30 && saved != 'Principal Engineer'; i++) {
      await t.pump(const Duration(milliseconds: 500));
      final me = await priyaApi.get('/auth/me') as Map<String, dynamic>;
      saved = ((me['user'] as Map)['profile'] as Map)['designation'] as String?;
    }
    expect(saved, 'Principal Engineer',
        reason: 'the profile change reached the server');
    await shot(t, '71-profile-saved');

    // The emergency page now offers the contact.
    open(t, c, Routes.emergency);
    await waitFor(t, find.byKey(const Key('call-contact')));
    await shot(t, '72-emergency-with-contact');
    c.read(routerProvider).pop();
    await t.pump(const Duration(seconds: 1));

    // The notification list and the bell work for a driver with activity.
    await openHome(t, c);
    await tapKey(t, 'open-notifications');
    await t.pump(const Duration(seconds: 2));
    await shot(t, '73-notifications');
    await openHome(t, c);
    await tap(t, find.byType(AppAvatar), what: 'the account avatar');
    await tapText(t, 'Sign out');
    await waitFor(t, find.text('Welcome back'));
    await shot(t, '74-signed-out');
    await signIn(t, 'priya@acme.test');
    await shot(t, '75-signed-back-in');
    // Put the sample account back as it was.
    await priyaApi._call('PATCH', '/me',
        {'designation': 'Senior Engineer', 'emergencyContact': null});
  });
}
