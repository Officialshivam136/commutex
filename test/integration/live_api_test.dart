// Talks to a REAL running CommuteX server over HTTP using the app's own ApiClient and repositories.
// Skipped unless the server address is supplied:
//
//   flutter test test/integration/live_api_test.dart --dart-define=API_BASE_URL=http://localhost:4000
//
// The server must be running its development database with the sample company (npm run dev in server/).
// It signs in as the sample account priya@acme.test and leaves the data as it found it: the evening
// commute it creates is removed again.
import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/auth/data/auth_repository_impl.dart';
import 'package:commutex/features/commute/data/commute_repository_impl.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/company/data/company_repository_impl.dart';
import 'package:commutex/features/profile/data/user_repository_impl.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:commutex/features/vehicles/data/vehicle_repository_impl.dart';
import 'package:flutter_test/flutter_test.dart';

const _apiBase = String.fromEnvironment('API_BASE_URL');
const _email = 'priya@acme.test';
const _password = 'Demo-Commute-2026';

void main() {
  if (_apiBase.isEmpty) {
    test('live API tests', () {},
        skip:
            'Set --dart-define=API_BASE_URL to run them against a real server.');
    return;
  }

  late MemoryTokenStorage tokens;
  late ApiClient api;
  late AuthRepositoryImpl auth;

  setUp(() {
    tokens = MemoryTokenStorage();
    api = ApiClient(baseUrl: '$_apiBase/api', tokens: tokens, isWeb: false);
    auth = AuthRepositoryImpl(api, tokens);
  });

  Future<AppUser> signIn() => auth.login(email: _email, password: _password);

  group('sign-in', () {
    test('with no session the server says nobody is signed in', () async {
      expect(await auth.restoreSession(), isNull);
    });

    test('a wrong password is INVALID_CREDENTIALS and stores nothing',
        () async {
      await expectLater(
        auth.login(email: _email, password: 'Not-The-Password-1'),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'INVALID_CREDENTIALS')),
      );
      expect(tokens.session, isNull);
    });

    test(
        'signing in keeps a session that survives a new client, and logout ends it',
        () async {
      final user = await signIn();
      expect(user.email, _email);
      expect(user.status, UserStatus.active);
      expect(tokens.session, isNotEmpty);

      final again =
          ApiClient(baseUrl: '$_apiBase/api', tokens: tokens, isWeb: false);
      expect((await AuthRepositoryImpl(again, tokens).restoreSession())?.email,
          _email);

      await auth.logout();
      expect(tokens.session, isNull);
      expect(await AuthRepositoryImpl(again, tokens).restoreSession(), isNull);
    });

    test('anything that needs a session is UNAUTHENTICATED without one',
        () async {
      await expectLater(
        VehicleRepositoryImpl(api).list(),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'UNAUTHENTICATED')),
      );
    });
  });

  group('signed in', () {
    setUp(() async => signIn());
    tearDown(() async => auth.logout());

    test('company has an office and areas', () async {
      final company = await CompanyRepositoryImpl(api).mine();
      expect(company.name, 'Acme Technologies');
      expect(company.readyForCommutes, isTrue);
    });

    test('vehicles parse, with their verification state', () async {
      final vehicles = await VehicleRepositoryImpl(api).list();
      expect(vehicles, isNotEmpty);
      expect(vehicles.first.registrationNumber, isNotEmpty);
    });

    test('profile update round-trips', () async {
      final users = UserRepositoryImpl(api);
      final before = await users.me();
      final updated = await users
          .updateProfile(const ProfileUpdate(designation: 'Staff Engineer'));
      expect(updated.profile.designation, 'Staff Engineer');
      await users.updateProfile(ProfileUpdate(
          designation: before.profile.designation,
          clearDesignation: before.profile.designation == null));
    });

    test(
        'a commute can be saved, paused and removed; a bad window is a field error',
        () async {
      final commute = CommuteRepositoryImpl(api);
      final company = await CompanyRepositoryImpl(api).mine();
      final draft = CommuteDraft(
        direction: CommuteDirection.evening,
        officeId: company.offices.first.id,
        zoneId: company.pickupZones.first.id,
        startMin: 17 * 60 + 30,
        endMin: 18 * 60 + 30,
        weekdays: const [1, 2, 3, 4, 5],
      );
      try {
        final saved = await commute.save(draft);
        expect(saved.direction, CommuteDirection.evening);
        expect(saved.startMin, 17 * 60 + 30);
        expect(saved.paused, isFalse);

        expect((await commute.setPaused(CommuteDirection.evening, true)).paused,
            isTrue);
        expect(
            (await commute.list()).any(
                (p) => p.direction == CommuteDirection.evening && p.paused),
            isTrue);

        await expectLater(
          commute.save(CommuteDraft(
            direction: CommuteDirection.evening,
            officeId: draft.officeId,
            zoneId: draft.zoneId,
            startMin: 17 * 60,
            endMin: 17 * 60 + 5,
            weekdays: const [1],
          )),
          throwsA(isA<ApiException>().having(
              (e) => e.messageFor('window'), 'window message', isNotNull)),
        );
      } finally {
        try {
          await commute.delete(CommuteDirection.evening);
        } on ApiException {
          // Nothing to clean up.
        }
      }
    });
  });
}
