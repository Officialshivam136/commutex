import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/commute.dart';
import '../domain/commute_repository.dart';

class CommuteRepositoryImpl implements CommuteRepository {
  CommuteRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  @override
  Future<List<CommutePreference>> list() => _guard(() async {
        final res = await _api.dio.get<List<dynamic>>('/commute');
        return [
          for (final p in res.data!)
            CommutePreference.fromJson(Map<String, dynamic>.from(p as Map))
        ];
      });

  @override
  Future<CommutePreference> save(CommuteDraft draft) => _guard(() async {
        final res = await _api.dio.put<Map<String, dynamic>>(
            '/commute/${draft.direction.api}',
            data: draft.toJson());
        return CommutePreference.fromJson(res.data!);
      });

  @override
  Future<CommutePreference> setPaused(
          CommuteDirection direction, bool paused) =>
      _guard(() async {
        final res = await _api.dio.patch<Map<String, dynamic>>(
            '/commute/${direction.api}',
            data: {'paused': paused});
        return CommutePreference.fromJson(res.data!);
      });

  @override
  Future<void> delete(CommuteDirection direction) => _guard(() async {
        await _api.dio.delete<void>('/commute/${direction.api}');
      });
}
