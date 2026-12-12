import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/notifications/domain/app_notification.dart';
import 'package:commutex/features/notifications/domain/notification_repository.dart';

Map<String, dynamic> notificationJson({
  String id = 'n1',
  String type = 'SEAT_REQUESTED',
  String title = 'New seat request',
  String body = 'Meera asked for a seat on your morning ride.',
  String? link = '/app/rides/6b033bd7388b712b8b65688e',
  bool read = false,
  String? createdAt,
}) =>
    {
      'id': id,
      'type': type,
      'title': title,
      'body': body,
      'link': link,
      'read': read,
      'createdAt': createdAt ??
          DateTime.now()
              .toUtc()
              .subtract(const Duration(minutes: 5))
              .toIso8601String(),
    };

/// A scripted notifications API that keeps read state like the server does.
class FakeNotificationRepository implements NotificationRepository {
  FakeNotificationRepository([List<Map<String, dynamic>>? items])
      : items = [...?items];

  final List<Map<String, dynamic>> items;
  final calls = <String>[];
  ApiException? error;
  ApiException? markError;

  @override
  Future<NotificationFeed> feed() async {
    calls.add('feed');
    if (error != null) throw error!;
    return NotificationFeed.fromJson({
      'unread': items.where((n) => n['read'] != true).length,
      'items': items,
    });
  }

  @override
  Future<void> markRead({List<String>? ids}) async {
    calls.add(ids == null ? 'markAll' : 'mark:${ids.join(',')}');
    if (markError != null) throw markError!;
    for (final n in items) {
      if (ids == null || ids.contains(n['id'])) n['read'] = true;
    }
  }
}
