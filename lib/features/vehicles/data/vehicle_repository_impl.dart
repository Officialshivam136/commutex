import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/vehicle.dart';
import '../domain/vehicle_repository.dart';

class VehicleRepositoryImpl implements VehicleRepository {
  VehicleRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  @override
  Future<List<Vehicle>> list() => _guard(() async {
        final res = await _api.dio.get<List<dynamic>>('/vehicles');
        return [
          for (final v in res.data!)
            Vehicle.fromJson(Map<String, dynamic>.from(v as Map))
        ];
      });

  @override
  Future<Vehicle> create(VehicleDraft draft) => _guard(() async {
        final res = await _api.dio
            .post<Map<String, dynamic>>('/vehicles', data: draft.toJson());
        return Vehicle.fromJson(res.data!);
      });

  @override
  Future<Vehicle> update(String id, VehicleUpdate update) => _guard(() async {
        final res = await _api.dio.patch<Map<String, dynamic>>('/vehicles/$id',
            data: update.toJson());
        return Vehicle.fromJson(res.data!);
      });

  @override
  Future<void> delete(String id) => _guard(() async {
        await _api.dio.delete<void>('/vehicles/$id');
      });
}
