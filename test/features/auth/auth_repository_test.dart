import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/auth/data/auth_repository_impl.dart';
import 'package:commutex/features/profile/data/user_repository_impl.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';

const _cookie =
    'cx_session=session-1; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax';

void main() {
  late MemoryTokenStorage tokens;

  setUp(() => tokens = MemoryTokenStorage());

  ApiClient client(FakeHttpAdapter a) => ApiClient(
      baseUrl: 'http://test/api', tokens: tokens, adapter: a, isWeb: false);

  Map<String, dynamic> signedIn({String status = 'ACTIVE'}) =>
      {'user': userJson(status: status)};

  group('AuthRepositoryImpl', () {
    test('login keeps the session cookie and returns the user', () async {
      final adapter = FakeHttpAdapter(
          (o) async => jsonBodyWithCookie(200, signedIn(), _cookie));
      final user = await AuthRepositoryImpl(client(adapter), tokens)
          .login(email: 'priya@acme.test', password: 'Sunrise-Commute-42');

      expect(user.email, 'priya@acme.test');
      expect(tokens.session, 'session-1');
      expect(adapter.requests.single.path, '/auth/login');
      expect(adapter.requests.single.data,
          {'email': 'priya@acme.test', 'password': 'Sunrise-Commute-42'});
    });

    test('verifyEmail signs in the same way', () async {
      final adapter = FakeHttpAdapter(
          (o) async => jsonBodyWithCookie(200, signedIn(), _cookie));
      await AuthRepositoryImpl(client(adapter), tokens)
          .verifyEmail(email: 'priya@acme.test', code: '123456');
      expect(adapter.requests.single.path, '/auth/verify-email');
      expect(adapter.requests.single.data,
          {'email': 'priya@acme.test', 'code': '123456'});
      expect(tokens.session, 'session-1');
    });

    test('surfaces server errors as ApiException with the stable code',
        () async {
      final adapter = FakeHttpAdapter((o) async => apiError(
          401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.'));
      await expectLater(
        AuthRepositoryImpl(client(adapter), tokens)
            .login(email: 'a@b.co', password: 'x'),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'INVALID_CREDENTIALS')),
      );
      expect(tokens.session, isNull);
    });

    test('register, resend, forgot and reset send the right payloads',
        () async {
      final adapter =
          FakeHttpAdapter((o) async => jsonBody(202, {'message': 'ok'}));
      final repo = AuthRepositoryImpl(client(adapter), tokens);

      await repo.register(email: 'a@b.co', password: 'pw');
      await repo.resendCode('a@b.co');
      await repo.forgotPassword('a@b.co');
      await repo.resetPassword(
          email: 'a@b.co', code: '123456', newPassword: 'new');

      expect(adapter.requests.map((r) => r.path), [
        '/auth/register',
        '/auth/resend-code',
        '/auth/forgot-password',
        '/auth/reset-password'
      ]);
      expect(adapter.requests.last.data,
          {'email': 'a@b.co', 'code': '123456', 'newPassword': 'new'});
    });

    test('field errors from the server are grouped by field', () async {
      final adapter = FakeHttpAdapter((o) async => apiError(
              400, 'WEAK_PASSWORD', 'Choose a stronger password.',
              fields: [
                {'field': 'password', 'message': 'Use at least 10 characters.'},
              ]));
      await expectLater(
        AuthRepositoryImpl(client(adapter), tokens)
            .register(email: 'a@b.co', password: 'pw'),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'WEAK_PASSWORD')
            .having((e) => e.messageFor('password'), 'password message',
                'Use at least 10 characters.')),
      );
    });

    test(
        'logout tells the server, then forgets the session even if the server is unreachable',
        () async {
      tokens.session = 'session-1';
      final adapter = FakeHttpAdapter((o) async => throw connectionError(o));
      await AuthRepositoryImpl(client(adapter), tokens).logout();

      expect(adapter.requests.single.path, '/auth/logout');
      expect(adapter.requests.single.headers['Cookie'], 'cx_session=session-1');
      expect(tokens.session, isNull);
    });

    group('restoreSession', () {
      test('asks the server who is signed in and returns that user', () async {
        tokens.session = 'session-1';
        final adapter = FakeHttpAdapter((o) async => jsonBody(200, signedIn()));
        final user =
            await AuthRepositoryImpl(client(adapter), tokens).restoreSession();
        expect(adapter.requests.single.path, '/auth/me');
        expect(user?.status, UserStatus.active);
      });

      test(
          'is null, and the stored session is forgotten, when the server says nobody is signed in',
          () async {
        tokens.session = 'stale';
        final adapter =
            FakeHttpAdapter((o) async => jsonBody(200, {'user': null}));
        expect(
            await AuthRepositoryImpl(client(adapter), tokens).restoreSession(),
            isNull);
        expect(tokens.session, isNull);
      });

      test(
          'keeps the session and reports a network error when the server is unreachable',
          () async {
        tokens.session = 'session-1';
        final adapter = FakeHttpAdapter((o) async => throw connectionError(o));
        await expectLater(
          AuthRepositoryImpl(client(adapter), tokens).restoreSession(),
          throwsA(isA<ApiException>()
              .having((e) => e.isNetwork, 'isNetwork', isTrue)),
        );
        expect(tokens.session, 'session-1');
      });

      test('keeps the session and reports the error on a server failure',
          () async {
        tokens.session = 'session-1';
        final adapter = FakeHttpAdapter(
            (o) async => apiError(500, 'INTERNAL_ERROR', 'oops'));
        await expectLater(
          AuthRepositoryImpl(client(adapter), tokens).restoreSession(),
          throwsA(
              isA<ApiException>().having((e) => e.statusCode, 'status', 500)),
        );
        expect(tokens.session, 'session-1');
      });
    });
  });

  group('UserRepositoryImpl', () {
    test('me and updateProfile map the response to a user', () async {
      final adapter = FakeHttpAdapter((o) async =>
          jsonBody(200, {'user': userJson(designation: 'Engineer')}));
      final repo = UserRepositoryImpl(client(adapter));

      expect((await repo.me()).profile.designation, 'Engineer');
      await repo.updateProfile(
          const ProfileUpdate(fullName: 'Priya Sharma', clearPhone: true));

      expect(adapter.requests.last.method, 'PATCH');
      expect(adapter.requests.last.path, '/me');
      expect(adapter.requests.last.data,
          {'fullName': 'Priya Sharma', 'phone': null});
    });

    test('requestDeletion returns the scheduled date and sends the password',
        () async {
      final adapter = FakeHttpAdapter((o) async => jsonBodyWithCookie(
          202,
          {'deletionScheduledFor': '2026-12-01T10:00:00.000Z'},
          'cx_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT'));
      tokens.session = 'session-1';
      final date = await UserRepositoryImpl(client(adapter))
          .requestDeletion(password: 'secret-pass');

      expect(date.toUtc(), DateTime.utc(2026, 12, 1, 10));
      expect(adapter.requests.single.method, 'POST');
      expect(adapter.requests.single.path, '/me/delete');
      expect(adapter.requests.single.data, {'password': 'secret-pass'});
      expect(tokens.session, isNull,
          reason: 'the server signs this device out');
    });

    test('cancelDeletion ("keep my account") returns the refreshed user',
        () async {
      final adapter = FakeHttpAdapter((o) async => jsonBody(200, signedIn()));
      final user = await UserRepositoryImpl(client(adapter)).cancelDeletion();
      expect(adapter.requests.map((r) => '${r.method} ${r.path}'),
          ['POST /me/keep']);
      expect(user.status, UserStatus.active);
    });

    test('errors become ApiException', () async {
      final adapter = FakeHttpAdapter((o) async => apiError(
          403, 'INVALID_CREDENTIALS', 'That password is not correct.'));
      await expectLater(
        UserRepositoryImpl(client(adapter)).requestDeletion(password: 'x'),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'INVALID_CREDENTIALS')),
      );
    });
  });
}
