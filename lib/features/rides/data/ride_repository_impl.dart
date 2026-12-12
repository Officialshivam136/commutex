import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../commute/domain/commute.dart';
import '../domain/ride.dart';
import '../domain/ride_repository.dart';

class RideRepositoryImpl implements RideRepository {
  RideRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  Ride _ride(Object? json) =>
      Ride.fromJson(Map<String, dynamic>.from(json as Map));
  List<Ride> _rides(Object? json) => [for (final r in json as List) _ride(r)];

  @override
  Future<List<Ride>> find(
          {CommuteDirection? direction, String? date, String? zoneId}) =>
      _guard(() async {
        final res =
            await _api.dio.get<List<dynamic>>('/rides', queryParameters: {
          if (direction != null) 'direction': direction.api,
          if (date != null) 'date': date,
          if (zoneId != null) 'zoneId': zoneId,
        });
        return _rides(res.data);
      });

  @override
  Future<List<Ride>> recommended() => _guard(() async =>
      _rides((await _api.dio.get<List<dynamic>>('/rides/recommended')).data));

  @override
  Future<List<Ride>> mine(TripScope scope) => _guard(() async => _rides(
      (await _api.dio.get<List<dynamic>>('/rides/mine',
              queryParameters: {'scope': scope.api}))
          .data));

  @override
  Future<List<Trip>> trips(TripScope scope) => _guard(() async {
        final res = await _api.dio.get<List<dynamic>>('/trips',
            queryParameters: {'scope': scope.api});
        return [
          for (final t in res.data!)
            Trip.fromJson(Map<String, dynamic>.from(t as Map))
        ];
      });

  @override
  Future<Ride> get(String id) => _guard(() async =>
      _ride((await _api.dio.get<Map<String, dynamic>>('/rides/$id')).data));

  @override
  Future<Ride> offer(RideDraft draft) =>
      _guard(() async => _ride((await _api.dio
              .post<Map<String, dynamic>>('/rides', data: draft.toJson()))
          .data));

  @override
  Future<Ride> cancel(String id, {String? reason}) => _guard(() async {
        final body = {
          if (reason != null && reason.trim().isNotEmpty)
            'reason': reason.trim()
        };
        return _ride((await _api.dio
                .post<Map<String, dynamic>>('/rides/$id/cancel', data: body))
            .data);
      });

  @override
  Future<Ride> requestSeat(String rideId, String zoneId) =>
      _guard(() async => _ride((await _api.dio.post<Map<String, dynamic>>(
              '/rides/$rideId/requests',
              data: {'zoneId': zoneId}))
          .data));

  @override
  Future<void> cancelBooking(String bookingId) => _guard(() async {
        await _api.dio.post<void>('/bookings/$bookingId/cancel');
      });

  @override
  Future<void> rate(String rideId,
          {required String rateeId, required int score, String? comment}) =>
      _guard(() async {
        final note = comment?.trim();
        await _api.dio.post<void>('/rides/$rideId/ratings', data: {
          'rateeId': rateeId,
          'score': score,
          'comment': note == null || note.isEmpty ? null : note,
        });
      });

  @override
  Future<Ride> respond(String bookingId, {required bool accept}) =>
      _guard(() async => _ride((await _api.dio.post<Map<String, dynamic>>(
              '/bookings/$bookingId/respond',
              data: {'accept': accept}))
          .data));
}
