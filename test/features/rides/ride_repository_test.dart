import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/rides/data/ride_repository_impl.dart';
import 'package:commutex/features/rides/domain/ride.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_rides.dart';
import '../../helpers/fakes.dart';

void main() {
  ApiClient client(FakeHttpAdapter a) => ApiClient(
      baseUrl: 'http://test/api',
      tokens: MemoryTokenStorage(),
      adapter: a,
      isWeb: false);
  RideRepositoryImpl repo(FakeHttpAdapter a) => RideRepositoryImpl(client(a));

  test('find asks for open rides with only the filters given', () async {
    final adapter = FakeHttpAdapter(
        (o) async => jsonBody(200, [rideJson(), rideJson(id: 'ride-2')]));
    final rides = await repo(adapter)
        .find(direction: CommuteDirection.morning, date: '2030-01-15');

    final r = adapter.requests.single;
    expect(r.method, 'GET');
    expect(r.path, '/rides');
    expect(r.queryParameters, {'direction': 'MORNING', 'date': '2030-01-15'});
    expect(rides.map((x) => x.id), ['ride-1', 'ride-2']);

    final none = FakeHttpAdapter((o) async => jsonBody(200, <dynamic>[]));
    await repo(none).find();
    expect(none.requests.single.queryParameters, isEmpty);
  });

  test('recommended rides carry why they match', () async {
    final adapter = FakeHttpAdapter((o) async => jsonBody(200, [
          rideJson(match: {
            'score': 90,
            'reasons': ['Your office']
          }),
        ]));
    final rides = await repo(adapter).recommended();
    expect(adapter.requests.single.path, '/rides/recommended');
    expect(rides.single.match?.reasons, ['Your office']);
  });

  test('my rides and my trips take a scope', () async {
    final rides =
        FakeHttpAdapter((o) async => jsonBody(200, [rideJson(isMine: true)]));
    expect((await repo(rides).mine(TripScope.past)).single.isMine, isTrue);
    expect(rides.requests.single.path, '/rides/mine');
    expect(rides.requests.single.queryParameters, {'scope': 'past'});

    final trips = FakeHttpAdapter((o) async => jsonBody(200, [
          {'booking': bookingJson(status: 'CONFIRMED'), 'ride': rideJson()},
        ]));
    final list = await repo(trips).trips(TripScope.upcoming);
    expect(trips.requests.single.path, '/trips');
    expect(trips.requests.single.queryParameters, {'scope': 'upcoming'});
    expect(list.single.booking.status, BookingStatus.confirmed);
    expect(list.single.ride.id, 'ride-1');
  });

  test('a single ride is fetched by id', () async {
    final adapter =
        FakeHttpAdapter((o) async => jsonBody(200, rideJson(id: 'abc')));
    expect((await repo(adapter).get('abc')).id, 'abc');
    expect(adapter.requests.single.path, '/rides/abc');
  });

  test('offering posts the draft and returns the created ride', () async {
    final adapter =
        FakeHttpAdapter((o) async => jsonBody(201, rideJson(isMine: true)));
    final draft = RideDraft(
      direction: CommuteDirection.morning,
      officeId: 'office-1',
      vehicleId: 'veh-1',
      departureAt: DateTime.utc(2030, 1, 15, 3, 30),
      seats: 3,
      zoneIds: const ['zone-1'],
    );
    final ride = await repo(adapter).offer(draft);

    final r = adapter.requests.single;
    expect(r.method, 'POST');
    expect(r.path, '/rides');
    expect(r.data, draft.toJson());
    expect(ride.isMine, isTrue);
  });

  test('cancelling a ride sends the reason only when there is one', () async {
    final adapter = FakeHttpAdapter(
        (o) async => jsonBody(200, rideJson(state: 'CANCELLED')));
    await repo(adapter).cancel('ride-1', reason: '  Car trouble ');
    expect(adapter.requests.single.path, '/rides/ride-1/cancel');
    expect(adapter.requests.single.data, {'reason': 'Car trouble'});

    final bare = FakeHttpAdapter(
        (o) async => jsonBody(200, rideJson(state: 'CANCELLED')));
    await repo(bare).cancel('ride-1', reason: '   ');
    expect(bare.requests.single.data, isEmpty);
  });

  test(
      'asking for a seat names the pickup area; withdrawing and answering use the booking id',
      () async {
    final ask = FakeHttpAdapter(
        (o) async => jsonBody(201, rideJson(myBooking: bookingJson())));
    final ride = await repo(ask).requestSeat('ride-1', 'zone-2');
    expect(ask.requests.single.path, '/rides/ride-1/requests');
    expect(ask.requests.single.data, {'zoneId': 'zone-2'});
    expect(ride.myBooking?.status, BookingStatus.requested);

    final cancel = FakeHttpAdapter((o) async => emptyBody(204));
    await repo(cancel).cancelBooking('book-1');
    expect(cancel.requests.single.method, 'POST');
    expect(cancel.requests.single.path, '/bookings/book-1/cancel');

    final respond =
        FakeHttpAdapter((o) async => jsonBody(200, rideJson(isMine: true)));
    await repo(respond).respond('book-1', accept: true);
    expect(respond.requests.single.path, '/bookings/book-1/respond');
    expect(respond.requests.single.data, {'accept': true});
  });

  test('the server’s rules arrive as stable codes', () async {
    for (final code in [
      'NO_SEATS',
      'RIDE_EXISTS',
      'NOT_A_DRIVER',
      'PROFILE_INCOMPLETE',
      'INVALID_STATE'
    ]) {
      final adapter = FakeHttpAdapter((o) async => apiError(409, code, 'No.'));
      await expectLater(
        repo(adapter).requestSeat('ride-1', 'zone-1'),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', code)),
      );
    }
  });

  test('field errors from an offer are readable by field', () async {
    final adapter = FakeHttpAdapter((o) async => apiError(
            400, 'VALIDATION_FAILED', 'Some fields need attention.',
            fields: [
              {
                'field': 'departureAt',
                'message': 'Choose a time at least 10 minutes from now.'
              },
            ]));
    await expectLater(
      repo(adapter).offer(RideDraft(
          direction: CommuteDirection.morning,
          officeId: 'o',
          vehicleId: 'v',
          departureAt: DateTime.utc(2030),
          seats: 1,
          zoneIds: const ['z'])),
      throwsA(isA<ApiException>().having((e) => e.messageFor('departureAt'),
          'message', contains('10 minutes'))),
    );
  });

  test('being offline is a network error, not a crash', () async {
    final adapter = FakeHttpAdapter((o) async => throw connectionError(o));
    await expectLater(
        repo(adapter).find(),
        throwsA(isA<ApiException>()
            .having((e) => e.isNetwork, 'isNetwork', isTrue)));
  });
}
