import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';

/// Tells the server which phone to send this person's notifications to.
class DeviceRepository {
  DeviceRepository(this._api);

  final ApiClient _api;

  Future<void> register(String token, String platform) async {
    try {
      await _api.dio
          .put<void>('/devices', data: {'token': token, 'platform': platform});
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  Future<void> unregister(String token) async {
    try {
      await _api.dio.delete<void>('/devices', data: {'token': token});
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }
}
