import 'dart:convert';
import 'dart:typed_data';

import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/commute/data/commute_repository_impl.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/company/data/company_repository_impl.dart';
import 'package:commutex/features/profile/data/user_repository_impl.dart';
import 'package:commutex/features/profile/domain/jpeg.dart';
import 'package:commutex/features/vehicles/data/vehicle_repository_impl.dart';
import 'package:commutex/features/vehicles/domain/vehicle.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fakes.dart';

void main() {
  late MemoryTokenStorage tokens;

  setUp(() => tokens = MemoryTokenStorage());

  ApiClient client(FakeHttpAdapter a) =>
      ApiClient(baseUrl: 'http://test/api', tokens: tokens, adapter: a);

  group('CompanyRepositoryImpl', () {
    test('reads my company with its policy, offices and pickup areas',
        () async {
      final adapter = FakeHttpAdapter(
          (o) async => jsonBody(200, companyJson(allowTwoWheelers: true)));
      final company = await CompanyRepositoryImpl(client(adapter)).mine();

      expect(adapter.requests.single.method, 'GET');
      expect(adapter.requests.single.path, '/company');
      expect(company.name, 'Acme');
      expect(company.policy.allowTwoWheelers, isTrue);
      expect(company.policy.requireVehicleVerification, isFalse);
      expect(company.offices.single.name, 'Head Office');
      expect(company.pickupZones.map((z) => z.name),
          ['Indiranagar', 'Koramangala']);
      expect(company.readyForCommutes, isTrue);
    });

    test('a company with no office or no area is not ready for commutes',
        () async {
      final adapter =
          FakeHttpAdapter((o) async => jsonBody(200, companyJson(zones: [])));
      expect(
          (await CompanyRepositoryImpl(client(adapter)).mine())
              .readyForCommutes,
          isFalse);
      final noOffice =
          FakeHttpAdapter((o) async => jsonBody(200, companyJson(offices: [])));
      expect(
          (await CompanyRepositoryImpl(client(noOffice)).mine())
              .readyForCommutes,
          isFalse);
    });

    test('failures become ApiException', () async {
      final adapter = FakeHttpAdapter(
          (o) async => apiError(403, 'FORBIDDEN', 'No access.'));
      await expectLater(
        CompanyRepositoryImpl(client(adapter)).mine(),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', 'FORBIDDEN')),
      );
    });
  });

  group('VehicleRepositoryImpl', () {
    test('lists my vehicles', () async {
      final adapter = FakeHttpAdapter((o) async => jsonBody(200, [
            vehicleJson(),
            vehicleJson(id: 'veh-2', category: 'TWO_WHEELER', capacity: 1)
          ]));
      final list = await VehicleRepositoryImpl(client(adapter)).list();

      expect(adapter.requests.single.path, '/vehicles');
      expect(list.map((v) => v.id), ['veh-1', 'veh-2']);
      expect(list.last.category, VehicleCategory.twoWheeler);
    });

    test('creates a vehicle with the safety-rules acceptance in the body',
        () async {
      final adapter = FakeHttpAdapter(
          (o) async => jsonBody(201, vehicleJson(color: 'White')));
      const draft = VehicleDraft(
        category: VehicleCategory.car,
        make: 'Maruti Suzuki',
        model: 'Swift',
        color: 'White',
        registrationNumber: 'KA01AB1234',
        passengerCapacity: 3,
        acceptSafetyRules: true,
      );
      final v = await VehicleRepositoryImpl(client(adapter)).create(draft);

      final r = adapter.requests.single;
      expect(r.method, 'POST');
      expect(r.path, '/vehicles');
      expect(r.data, draft.toJson());
      expect((r.data as Map)['acceptSafetyRules'], isTrue);
      expect(v.color, 'White');
    });

    test(
        'updates only the changed fields (PATCH), including an explicit null colour',
        () async {
      final adapter =
          FakeHttpAdapter((o) async => jsonBody(200, vehicleJson()));
      await VehicleRepositoryImpl(client(adapter)).update(
          'veh-1', const VehicleUpdate(model: 'Dzire', clearColor: true));

      final r = adapter.requests.single;
      expect(r.method, 'PATCH');
      expect(r.path, '/vehicles/veh-1');
      expect(r.data, {'model': 'Dzire', 'color': null});
    });

    test('deletes a vehicle', () async {
      final adapter = FakeHttpAdapter((o) async => emptyBody(204));
      await VehicleRepositoryImpl(client(adapter)).delete('veh-1');
      expect(adapter.requests.single.method, 'DELETE');
      expect(adapter.requests.single.path, '/vehicles/veh-1');
    });

    test('server rules arrive as stable codes and field errors', () async {
      final adapter = FakeHttpAdapter((o) async => apiError(
            400,
            'VALIDATION_FAILED',
            'Some fields need attention.',
            fields: [
              {
                'field': 'passengerCapacity',
                'message': 'A two-wheeler carries exactly one pillion rider.'
              },
            ],
          ));
      await expectLater(
        VehicleRepositoryImpl(client(adapter)).create(const VehicleDraft(
          category: VehicleCategory.twoWheeler,
          make: 'Honda',
          model: 'Activa',
          registrationNumber: 'KA01AB1234',
          passengerCapacity: 2,
          acceptSafetyRules: true,
        )),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'VALIDATION_FAILED')
            .having((e) => e.fieldErrors.single.field, 'field',
                'passengerCapacity')),
      );
    });

    test('a duplicate plate and a vehicle in use are distinguishable by code',
        () async {
      final dup = FakeHttpAdapter((o) async =>
          apiError(409, 'VEHICLE_EXISTS', 'You already have this vehicle.'));
      await expectLater(
        VehicleRepositoryImpl(client(dup)).update(
            'veh-1', const VehicleUpdate(registrationNumber: 'KA01AB1234')),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'VEHICLE_EXISTS')),
      );
      final inUse = FakeHttpAdapter((o) async =>
          apiError(409, 'VEHICLE_IN_USE', 'Part of upcoming rides.'));
      await expectLater(
        VehicleRepositoryImpl(client(inUse)).delete('veh-1'),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'VEHICLE_IN_USE')),
      );
    });

    test('no connection is reported as a network failure, not a crash',
        () async {
      final adapter = FakeHttpAdapter((o) async => throw connectionError(o));
      await expectLater(
        VehicleRepositoryImpl(client(adapter)).list(),
        throwsA(isA<ApiException>()
            .having((e) => e.isNetwork, 'isNetwork', isTrue)),
      );
    });
  });

  group('CommuteRepositoryImpl', () {
    test('lists my commute preferences', () async {
      final adapter = FakeHttpAdapter((o) async => jsonBody(200, [
            commuteJson(),
            commuteJson(direction: 'EVENING', start: '17:30', end: '18:30')
          ]));
      final list = await CommuteRepositoryImpl(client(adapter)).list();

      expect(adapter.requests.single.path, '/commute');
      expect(list.map((p) => p.direction),
          [CommuteDirection.morning, CommuteDirection.evening]);
      expect(list.last.startMin, 17 * 60 + 30);
    });

    test('saving replaces the direction with a PUT of minutes after midnight',
        () async {
      final adapter =
          FakeHttpAdapter((o) async => jsonBody(200, commuteJson()));
      const draft = CommuteDraft(
        direction: CommuteDirection.morning,
        officeId: 'office-1',
        zoneId: 'zone-1',
        startMin: 510,
        endMin: 555,
        weekdays: [1, 2, 3, 4, 5],
      );
      await CommuteRepositoryImpl(client(adapter)).save(draft);

      final r = adapter.requests.single;
      expect(r.method, 'PUT');
      expect(r.path, '/commute/MORNING');
      expect(r.data, containsPair('zoneId', 'zone-1'));
      expect(r.data, containsPair('startMin', 510));
      expect(r.data, containsPair('endMin', 555));
      expect(r.data, isNot(contains('direction')),
          reason: 'the direction is in the URL');
    });

    test('pausing is a PATCH of one field on the direction', () async {
      final adapter = FakeHttpAdapter(
          (o) async => jsonBody(200, commuteJson(paused: true)));
      final p = await CommuteRepositoryImpl(client(adapter))
          .setPaused(CommuteDirection.evening, true);

      final r = adapter.requests.single;
      expect(r.method, 'PATCH');
      expect(r.path, '/commute/EVENING');
      expect(r.data, {'paused': true});
      expect(p.paused, isTrue);
    });

    test('deleting is addressed by direction', () async {
      final adapter = FakeHttpAdapter((o) async => emptyBody(204));
      await CommuteRepositoryImpl(client(adapter))
          .delete(CommuteDirection.morning);
      expect(adapter.requests.single.method, 'DELETE');
      expect(adapter.requests.single.path, '/commute/MORNING');
    });

    test(
        'a rule the server enforces (zone from another company, say) surfaces as its code',
        () async {
      final adapter = FakeHttpAdapter(
          (o) async => apiError(404, 'NOT_FOUND', 'That area does not exist.'));
      await expectLater(
        CommuteRepositoryImpl(client(adapter))
            .setPaused(CommuteDirection.morning, true),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', 'NOT_FOUND')),
      );
    });
  });

  group('UserRepositoryImpl photos', () {
    // SOI, an Exif APP1 segment, a quantisation-table segment, start of scan, image data, EOI.
    final exif = [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
    final jpegWithExif = Uint8List.fromList([
      0xff, 0xd8, ...exif, //
      0xff, 0xdb, 0x00, 0x04, 0x01, 0x02, //
      0xff, 0xda, 0x00, 0x04, 0x03, 0x04, 0x11, 0x22, 0xff, 0xd9,
    ]);

    test('upload sends a JPEG data URL with the camera data stripped',
        () async {
      final adapter = FakeHttpAdapter((o) async => jsonBody(
          200, {'user': userJson(avatarUrl: '/api/users/user-1/photo?v=abc')}));
      final user = await UserRepositoryImpl(client(adapter))
          .uploadPhoto(jpegWithExif, 'image/jpeg');

      final r = adapter.requests.single;
      expect(r.method, 'PUT');
      expect(r.path, '/me/photo');
      final url = (r.data as Map)['dataUrl'] as String;
      expect(url, startsWith('data:image/jpeg;base64,'));
      final sent =
          base64Decode(url.substring('data:image/jpeg;base64,'.length));
      expect(stripJpegMetadata(jpegWithExif), sent);
      expect(sent.length, lessThan(jpegWithExif.length));
      expect(String.fromCharCodes(sent), isNot(contains('Exif')));
      expect(user.profile.avatarUrl, '/api/users/user-1/photo?v=abc');
    });

    test('anything that is not a JPEG is refused before it is sent', () async {
      final adapter =
          FakeHttpAdapter((o) async => jsonBody(200, {'user': userJson()}));
      await expectLater(
        UserRepositoryImpl(client(adapter)).uploadPhoto(tinyPng, 'image/png'),
        throwsA(
            isA<ApiException>().having((e) => e.code, 'code', 'INVALID_IMAGE')),
      );
      expect(adapter.requests, isEmpty);
    });

    test('a refusal from the server is reported with its code', () async {
      final adapter = FakeHttpAdapter((o) async =>
          apiError(422, 'INVALID_IMAGE', 'That photo is too small.'));
      await expectLater(
        UserRepositoryImpl(client(adapter))
            .uploadPhoto(jpegWithExif, 'image/jpeg'),
        throwsA(
            isA<ApiException>().having((e) => e.code, 'code', 'INVALID_IMAGE')),
      );
    });

    test('removing deletes the photo and returns the user', () async {
      final adapter =
          FakeHttpAdapter((o) async => jsonBody(200, {'user': userJson()}));
      final user = await UserRepositoryImpl(client(adapter)).removePhoto();

      expect(adapter.requests.map((r) => '${r.method} ${r.path}'),
          ['DELETE /me/photo']);
      expect(user.profile.avatarUrl, isNull);
    });

    test(
        'downloading asks for bytes; the /api prefix the server puts in the path is not doubled',
        () async {
      final adapter = FakeHttpAdapter(
          (o) async => ResponseBody.fromBytes(tinyPng, 200, headers: {
                Headers.contentTypeHeader: ['image/jpeg'],
              }));
      final bytes = await UserRepositoryImpl(client(adapter))
          .downloadPhoto('/api/users/user-1/photo?v=abc');

      final r = adapter.requests.single;
      expect(r.method, 'GET');
      expect(r.uri.toString(), 'http://test/api/users/user-1/photo?v=abc');
      expect(r.responseType, ResponseType.bytes);
      expect(bytes, tinyPng);
    });

    test(
        'a missing photo is an ApiException (so the avatar falls back to initials)',
        () async {
      final adapter =
          FakeHttpAdapter((o) async => apiError(404, 'NOT_FOUND', 'No photo.'));
      await expectLater(
        UserRepositoryImpl(client(adapter))
            .downloadPhoto('/api/users/user-1/photo'),
        throwsA(isA<ApiException>().having((e) => e.statusCode, 'status', 404)),
      );
    });

    test(
        'me() reads the signed-in user, and a null user means the session is gone',
        () async {
      final ok = FakeHttpAdapter(
          (o) async => jsonBody(200, {'user': userJson(showPhoto: false)}));
      expect((await UserRepositoryImpl(client(ok)).me()).profile.showPhoto,
          isFalse);
      expect(ok.requests.single.path, '/auth/me');

      final gone = FakeHttpAdapter((o) async => jsonBody(200, {'user': null}));
      await expectLater(
        UserRepositoryImpl(client(gone)).me(),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'UNAUTHENTICATED')),
      );
    });
  });
}
