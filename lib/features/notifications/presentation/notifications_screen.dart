import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../domain/app_notification.dart';
import 'notification_providers.dart';

IconData _iconFor(String type) => switch (type) {
      'SEAT_REQUESTED' => Icons.person_add_alt_outlined,
      'SEAT_CONFIRMED' => Icons.check_circle_outline,
      'SEAT_DECLINED' => Icons.highlight_off,
      'SEAT_RELEASED' => Icons.event_seat_outlined,
      'RIDE_CANCELLED' => Icons.event_busy_outlined,
      'APPROVAL_NEEDED' => Icons.how_to_reg_outlined,
      _ => Icons.notifications_none,
    };

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  Future<void> _open(
      BuildContext context, WidgetRef ref, AppNotification n) async {
    final route = n.route;
    // Marking read is a courtesy: if it fails the person still gets where they were going.
    if (!n.read) {
      try {
        await ref.read(notificationRepositoryProvider).markRead(ids: [n.id]);
      } on ApiException {
        // Left unread; it will show as unread next time.
      }
      ref.invalidate(notificationFeedProvider);
    }
    if (route != null && context.mounted) context.push(route);
  }

  Future<void> _markAll(BuildContext context, WidgetRef ref) async {
    try {
      await ref.read(notificationRepositoryProvider).markRead();
      ref.invalidate(notificationFeedProvider);
    } on ApiException catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final feed = ref.watch(notificationFeedProvider);
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    Future<void> refresh() async {
      ref.invalidate(notificationFeedProvider);
      await ref.read(notificationFeedProvider.future);
    }

    Widget scrollable(List<Widget> children) => RefreshIndicator(
          onRefresh: refresh,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(
                    Space.xl, Space.lg, Space.xl, Space.xxl),
                children: children,
              ),
            ),
          ),
        );

    final unread = feed.valueOrNull?.unread ?? 0;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (unread > 0)
            TextButton(
                key: const Key('mark-all-read'),
                onPressed: () => _markAll(context, ref),
                child: const Text('Mark all read')),
        ],
      ),
      body: SafeArea(
        child: feed.when(
          loading: () => scrollable([
            for (var i = 0; i < 4; i++) ...[
              Skeleton.card(height: 84),
              const SizedBox(height: Space.md)
            ]
          ]),
          error: (e, _) => scrollable([
            ErrorState(
                message: e is ApiException
                    ? e.message
                    : 'Could not load notifications.',
                onRetry: refresh),
          ]),
          data: (data) => data.items.isEmpty
              ? scrollable(const [
                  EmptyState(
                    icon: Icons.notifications_none,
                    title: 'Nothing yet',
                    message:
                        'Seat requests, answers from drivers and cancelled rides show up here.',
                  ),
                ])
              : scrollable([
                  for (final n in data.items) ...[
                    AppCard(
                      key: Key('notification-${n.id}'),
                      highlight: !n.read,
                      onTap: () => _open(context, ref, n),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(_iconFor(n.type),
                              color: n.read ? c.textMuted : c.accent),
                          const SizedBox(width: Space.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(children: [
                                  Expanded(
                                      child: Text(n.title,
                                          style: n.read
                                              ? text.titleSmall
                                              : text.titleSmall!.copyWith(
                                                  fontWeight:
                                                      FontWeight.w700))),
                                  if (!n.read)
                                    Semantics(
                                        label: 'Unread',
                                        child: Container(
                                            width: 8,
                                            height: 8,
                                            decoration: BoxDecoration(
                                                color: c.accent,
                                                shape: BoxShape.circle))),
                                ]),
                                const SizedBox(height: 2),
                                Text(n.body, style: text.bodySmall),
                                const SizedBox(height: Space.xs),
                                Text(timeAgo(n.createdAt),
                                    style: text.labelSmall!
                                        .copyWith(color: c.textMuted)),
                              ],
                            ),
                          ),
                          if (n.route != null)
                            Padding(
                                padding: const EdgeInsets.only(left: Space.sm),
                                child: Icon(Icons.chevron_right,
                                    color: c.textMuted)),
                        ],
                      ),
                    ),
                    const SizedBox(height: Space.md),
                  ],
                ]),
        ),
      ),
    );
  }
}
