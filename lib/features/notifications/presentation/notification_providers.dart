import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/notification_repository_impl.dart';
import '../domain/app_notification.dart';
import '../domain/notification_repository.dart';

final notificationRepositoryProvider = Provider<NotificationRepository>(
  (ref) => NotificationRepositoryImpl(ref.watch(apiClientProvider)),
);

/// The newest notifications and the unread count. Invalidate to refresh.
final notificationFeedProvider = FutureProvider.autoDispose<NotificationFeed>(
  (ref) => ref.watch(notificationRepositoryProvider).feed(),
);

/// How many notifications are unread. Zero while loading or if it could not be loaded: better no badge than a wrong one.
final unreadCountProvider = Provider.autoDispose<int>(
  (ref) => ref.watch(notificationFeedProvider).valueOrNull?.unread ?? 0,
);
