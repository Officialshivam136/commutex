import '../../../app/routes.dart';

/// One in-app notification, as the server describes it.
class AppNotification {
  const AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.read,
    required this.createdAt,
    this.link,
  });

  final String id;

  /// A stable name for the event, e.g. SEAT_REQUESTED or RIDE_CANCELLED.
  final String type;
  final String title;
  final String body;
  final bool read;
  final DateTime createdAt;

  /// A website path such as /app/rides/<id>. Use [route] for where it leads in this app.
  final String? link;

  /// Where tapping this notification should go in the app, or null if it leads nowhere here.
  String? get route => routeForLink(link);

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: j['id'] as String,
        type: j['type'] as String? ?? '',
        title: j['title'] as String,
        body: j['body'] as String? ?? '',
        link: j['link'] as String?,
        read: j['read'] as bool? ?? false,
        createdAt: DateTime.parse(j['createdAt'] as String),
      );

  AppNotification asRead() => AppNotification(
      id: id,
      type: type,
      title: title,
      body: body,
      link: link,
      read: true,
      createdAt: createdAt);
}

/// The newest notifications and how many are unread (which can exceed what is listed).
class NotificationFeed {
  const NotificationFeed({required this.unread, required this.items});

  final int unread;
  final List<AppNotification> items;

  factory NotificationFeed.fromJson(Map<String, dynamic> j) => NotificationFeed(
        unread: (j['unread'] as num).toInt(),
        items: [
          for (final n in j['items'] as List)
            AppNotification.fromJson(Map<String, dynamic>.from(n as Map))
        ],
      );
}

/// Maps a website path from the server to a route in this app. Pages the app does not have (the admin
/// tools, safety centre) lead nowhere, so the notification is shown but not tappable.
String? routeForLink(String? link) {
  if (link == null || link.isEmpty) return null;
  final path = Uri.tryParse(link)?.path ?? '';
  final ride = RegExp(r'^/app/rides/([a-f\d]{24})$', caseSensitive: false)
      .firstMatch(path);
  if (ride != null) {
    return Uri(path: Routes.ride, queryParameters: {'id': ride.group(1)!})
        .toString();
  }
  switch (path) {
    case '/app':
      return Routes.home;
    case '/app/find':
      return Routes.rides;
    case '/app/vehicles':
      return Routes.vehicles;
    case '/app/commute':
      return Routes.commute;
  }
  return null;
}

/// "Just now", "5 min ago", "3 h ago", "Yesterday", or "24 Nov" (India calendar days).
String timeAgo(DateTime at, {DateTime? now}) {
  final current = now ?? DateTime.now();
  final diff = current.difference(at);
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
  if (diff.inHours < 24) return '${diff.inHours} h ago';
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec'
  ];
  final d = at.toUtc().add(const Duration(hours: 5, minutes: 30));
  final c = current.toUtc().add(const Duration(hours: 5, minutes: 30));
  final days = DateTime.utc(c.year, c.month, c.day)
      .difference(DateTime.utc(d.year, d.month, d.day))
      .inDays;
  return days == 1 ? 'Yesterday' : '${d.day} ${months[d.month - 1]}';
}
