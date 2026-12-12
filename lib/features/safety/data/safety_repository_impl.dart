import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/safety.dart';
import '../domain/safety_repository.dart';

class SafetyRepositoryImpl implements SafetyRepository {
  SafetyRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  @override
  Future<void> report(ReportDraft draft) => _guard(() async {
        await _api.dio.post<void>('/reports', data: draft.toJson());
      });

  @override
  Future<List<MyReport>> myReports() => _guard(() async {
        final res = await _api.dio.get<List<dynamic>>('/reports/mine');
        return [
          for (final r in res.data!)
            MyReport.fromJson(Map<String, dynamic>.from(r as Map))
        ];
      });

  @override
  Future<List<BlockedPerson>> blocked() => _guard(() async {
        final res = await _api.dio.get<List<dynamic>>('/blocks');
        return [
          for (final b in res.data!)
            BlockedPerson.fromJson(Map<String, dynamic>.from(b as Map))
        ];
      });

  @override
  Future<void> block(String userId) => _guard(() async {
        await _api.dio.post<void>('/blocks', data: {'userId': userId});
      });

  @override
  Future<void> unblock(String userId) => _guard(() async {
        await _api.dio.delete<void>('/blocks/$userId');
      });
}
