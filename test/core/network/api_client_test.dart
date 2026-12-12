import 'dart:async';

import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/session_expiry_bus.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';

void main() {
  late MemoryTokenStorage tokens;
  late SessionExpiryBus bus;
  late int expiredEvents;
  late StreamSubscription<void> sub;

  setUp(() {
    tokens = MemoryTokenStorage()..session = 'stored-token';
    bus = SessionExpiryBus();
    expiredEvents = 0;
    sub = bus.stream.listen((_) => expiredEvents++);
  });

  tearDown(() async {
    await sub.cancel();
    bus.dispose();
  });

  ApiClient client(FakeHttpAdapter adapter, {bool web = false}) => ApiClient(
      baseUrl: 'http://test/api',
      tokens: tokens,
      expiryBus: bus,
      adapter: adapter,
      isWeb: web);

  test(
      'every request says it comes from the app, and carries the stored session as a cookie',
      () async {
    final adapter = FakeHttpAdapter((o) async => jsonBody(200, {'ok': true}));
    await client(adapter).dio.get<dynamic>('/vehicles');

    final r = adapter.requests.single;
    expect(r.uri.toString(), 'http://test/api/vehicles');
    expect(r.headers['X-Requested-With'], 'commutex');
    expect(r.headers['Cookie'], 'cx_session=stored-token');
  });

  test('sends no cookie when there is no session', () async {
    tokens.session = null;
    final adapter = FakeHttpAdapter((o) async => jsonBody(200, {'user': null}));
    await client(adapter).dio.get<dynamic>('/auth/me');
    expect(adapter.requests.single.headers.containsKey('Cookie'), isFalse);
  });

  test(
      'in a browser the cookie jar does the work, so the app never sets Cookie itself',
      () async {
    final adapter = FakeHttpAdapter((o) async => jsonBody(200, {}));
    await client(adapter, web: true).dio.get<dynamic>('/vehicles');
    expect(adapter.requests.single.headers.containsKey('Cookie'), isFalse);
    expect(adapter.requests.single.headers['X-Requested-With'], 'commutex');
  });

  test('keeps the session cookie the server sets on sign-in', () async {
    tokens.session = null;
    final adapter = FakeHttpAdapter((o) async => jsonBodyWithCookie(
        200,
        {'user': userJson()},
        'cx_session=fresh-token; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax'));
    await client(adapter).dio.post<dynamic>('/auth/login', data: {});
    expect(tokens.session, 'fresh-token');
  });

  test('forgets the session when the server clears the cookie', () async {
    final adapter = FakeHttpAdapter((o) async => jsonBodyWithCookie(
        202,
        {'deletionScheduledFor': 'x'},
        'cx_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT'));
    await client(adapter).dio.post<dynamic>('/me/delete', data: {});
    expect(tokens.session, isNull);
  });

  test('ignores other cookies', () async {
    final adapter = FakeHttpAdapter(
        (o) async => jsonBodyWithCookie(200, {}, 'theme=dark; Path=/'));
    await client(adapter).dio.get<dynamic>('/vehicles');
    expect(tokens.session, 'stored-token');
  });

  test(
      'UNAUTHENTICATED ends the session: stored token wiped and the app told once',
      () async {
    final adapter = FakeHttpAdapter(
        (o) async => apiError(401, 'UNAUTHENTICATED', 'Please sign in again.'));
    await expectLater(
        client(adapter).dio.get<dynamic>('/vehicles'), throwsA(anything));
    await Future<void>.delayed(Duration.zero);
    expect(tokens.session, isNull);
    expect(expiredEvents, 1);
  });

  test('a wrong password is not a session ending', () async {
    final adapter = FakeHttpAdapter((o) async => apiError(
        401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.'));
    await expectLater(
        client(adapter).dio.post<dynamic>('/auth/login', data: {}),
        throwsA(anything));
    await Future<void>.delayed(Duration.zero);
    expect(tokens.session, 'stored-token');
    expect(expiredEvents, 0);
  });

  test('server trouble and being offline keep the session', () async {
    final down =
        FakeHttpAdapter((o) async => apiError(503, 'UNAVAILABLE', 'down'));
    await expectLater(
        client(down).dio.get<dynamic>('/vehicles'), throwsA(anything));
    final offline = FakeHttpAdapter((o) async => throw connectionError(o));
    await expectLater(
        client(offline).dio.get<dynamic>('/vehicles'), throwsA(anything));
    expect(tokens.session, 'stored-token');
    expect(expiredEvents, 0);
  });
}
