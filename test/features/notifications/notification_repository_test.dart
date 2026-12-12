import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/notifications/data/notification_repository_impl.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_notifications.dart';
import '../../helpers/fakes.dart';

void main() {
  NotificationRepositoryImpl repo(FakeHttpAdapter a) =>
      NotificationRepositoryImpl(ApiClient(
          baseUrl: 'http://test/api',
          tokens: MemoryTokenStorage(),
          adapter: a,
          isWeb: false));

  test('reads the feed: the unread count and the items', () async {
    final adapter = FakeHttpAdapter((o) async => jsonBody(200, {
          'unread': 1,
          'items': [notificationJson(), notificationJson(id: 'n2', read: true)],
        }));
    final feed = await repo(adapter).feed();

    expect(adapter.requests.single.method, 'GET');
    expect(adapter.requests.single.path, '/notifications');
    expect(feed.unread, 1);
    expect(feed.items.map((n) => n.read), [false, true]);
  });

  test('marking some read sends their ids', () async {
    final adapter = FakeHttpAdapter((o) async => emptyBody(204));
    await repo(adapter).markRead(ids: ['n1', 'n2']);
    expect(adapter.requests.single.method, 'POST');
    expect(adapter.requests.single.path, '/notifications/read');
    expect(adapter.requests.single.data, {
      'ids': ['n1', 'n2']
    });
  });

  test(
      'marking all read sends no ids, which the server takes to mean every unread one',
      () async {
    final adapter = FakeHttpAdapter((o) async => emptyBody(204));
    await repo(adapter).markRead();
    expect(adapter.requests.single.data, isEmpty);
  });

  test('failures become ApiException', () async {
    final adapter = FakeHttpAdapter(
        (o) async => apiError(401, 'UNAUTHENTICATED', 'Please sign in again.'));
    await expectLater(
        repo(adapter).feed(),
        throwsA(isA<ApiException>()
            .having((e) => e.code, 'code', 'UNAUTHENTICATED')));
    final offline = FakeHttpAdapter((o) async => throw connectionError(o));
    await expectLater(
        repo(offline).markRead(),
        throwsA(isA<ApiException>()
            .having((e) => e.isNetwork, 'isNetwork', isTrue)));
  });
}
