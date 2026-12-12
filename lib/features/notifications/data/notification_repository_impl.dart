import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/app_notification.dart';
import '../domain/notification_repository.dart';

class NotificationRepositoryImpl implements NotificationRepository {
  NotificationRepositoryImpl(this._api);

  final ApiClient _api;

  @override
  Future<NotificationFeed> feed() async {
    try {
      final res = await _api.dio.get<Map<String, dynamic>>('/notifications');
      return NotificationFeed.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  @override
  Future<void> markRead({List<String>? ids}) async {
    try {
      await _api.dio.post<void>('/notifications/read',
          data: {if (ids != null) 'ids': ids});
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }
}
