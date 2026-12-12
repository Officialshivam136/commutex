import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/schedule.dart';
import '../domain/schedule_repository.dart';

class ScheduleRepositoryImpl implements ScheduleRepository {
  ScheduleRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  Schedule _one(Object? json) =>
      Schedule.fromJson(Map<String, dynamic>.from(json as Map));

  @override
  Future<List<Schedule>> list() => _guard(() async {
        final res = await _api.dio.get<List<dynamic>>('/schedules');
        return [for (final s in res.data!) _one(s)];
      });

  @override
  Future<Schedule> create(ScheduleDraft draft) =>
      _guard(() async => _one((await _api.dio
              .post<Map<String, dynamic>>('/schedules', data: draft.toJson()))
          .data));

  @override
  Future<Schedule> setActive(String id, {required bool active}) =>
      _guard(() async => _one((await _api.dio.patch<Map<String, dynamic>>(
              '/schedules/$id',
              data: {'active': active}))
          .data));

  @override
  Future<Schedule> skip(String id, String date) => _guard(() async => _one(
      (await _api.dio.post<Map<String, dynamic>>('/schedules/$id/skip',
              data: {'date': date}))
          .data));

  @override
  Future<void> remove(String id) => _guard(() async {
        await _api.dio.delete<void>('/schedules/$id');
      });
}
