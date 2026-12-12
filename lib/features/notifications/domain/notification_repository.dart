import 'app_notification.dart';

/// The signed-in user's notifications. Every method throws `ApiException` on failure.
abstract class NotificationRepository {
  Future<NotificationFeed> feed();

  /// Marks the given notifications read, or every unread one when [ids] is null.
  Future<void> markRead({List<String>? ids});
}
