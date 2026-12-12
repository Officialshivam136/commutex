import 'package:commutex/app/routes.dart';
import 'package:commutex/features/notifications/domain/app_notification.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_notifications.dart';

void main() {
  const rideId = '6b033bd7388b712b8b65688e';

  group('where a notification leads', () {
    test('a ride link opens that ride in the app', () {
      expect(routeForLink('/app/rides/$rideId'), '${Routes.ride}?id=$rideId');
    });

    test('the other website pages the app has map to their screens', () {
      expect(routeForLink('/app'), Routes.home);
      expect(routeForLink('/app/find'), Routes.rides);
      expect(routeForLink('/app/vehicles'), Routes.vehicles);
      expect(routeForLink('/app/commute'), Routes.commute);
    });

    test(
        'pages the app does not have lead nowhere, rather than to a broken screen',
        () {
      expect(routeForLink('/admin/reports'), isNull);
      expect(routeForLink('/admin/people?status=PENDING_APPROVAL'), isNull);
      expect(routeForLink('/app/safety'), isNull);
      expect(routeForLink('/app/rides/not-an-id'), isNull);
      expect(routeForLink(null), isNull);
      expect(routeForLink(''), isNull);
    });
  });

  group('timeAgo', () {
    final now = DateTime.utc(2030, 1, 15, 10);
    test('minutes, then hours', () {
      expect(timeAgo(now.subtract(const Duration(seconds: 20)), now: now),
          'Just now');
      expect(timeAgo(now.subtract(const Duration(minutes: 5)), now: now),
          '5 min ago');
      expect(timeAgo(now.subtract(const Duration(minutes: 59)), now: now),
          '59 min ago');
      expect(
          timeAgo(now.subtract(const Duration(hours: 3)), now: now), '3 h ago');
    });

    test('yesterday and older are India calendar days', () {
      expect(timeAgo(now.subtract(const Duration(hours: 26)), now: now),
          'Yesterday');
      expect(timeAgo(DateTime.utc(2030, 1, 10, 6), now: now), '10 Jan');
      // 19:00 UTC on the 13th is 12:30 AM on the 14th in India, so it was "yesterday" from the 15th.
      expect(timeAgo(DateTime.utc(2030, 1, 13, 19), now: now), 'Yesterday');
    });
  });

  group('parsing', () {
    test('reads a notification', () {
      final n = AppNotification.fromJson(
          notificationJson(read: true, createdAt: '2030-01-15T09:00:00.000Z'));
      expect(n.id, 'n1');
      expect(n.type, 'SEAT_REQUESTED');
      expect(n.title, 'New seat request');
      expect(n.read, isTrue);
      expect(n.createdAt, DateTime.utc(2030, 1, 15, 9));
      expect(n.route, '${Routes.ride}?id=$rideId');
      expect(n.asRead().read, isTrue);
    });

    test('reads the feed with its unread count, which can exceed the page', () {
      final feed = NotificationFeed.fromJson({
        'unread': 73,
        'items': [notificationJson(), notificationJson(id: 'n2', read: true)],
      });
      expect(feed.unread, 73);
      expect(feed.items.map((n) => n.id), ['n1', 'n2']);
    });

    test('a missing link is fine', () {
      expect(
          AppNotification.fromJson(notificationJson(link: null)).route, isNull);
    });
  });
}
