import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/app_router.dart';
import '../../auth/presentation/session_controller.dart';
import '../../notifications/domain/app_notification.dart';
import '../../notifications/presentation/notification_providers.dart';
import '../../profile/domain/app_user.dart';
import 'push_providers.dart';

/// Wraps the app: once someone is signed in and active, starts push, registers this phone with the server, keeps the
/// token fresh, refreshes the bell when a notification arrives, and opens the right screen when one is tapped.
class PushCoordinator extends ConsumerStatefulWidget {
  const PushCoordinator({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<PushCoordinator> createState() => _PushCoordinatorState();
}

class _PushCoordinatorState extends ConsumerState<PushCoordinator> {
  final _subs = <StreamSubscription<Object?>>[];
  bool _started = false;

  @override
  void dispose() {
    _end();
    super.dispose();
  }

  bool _isActive(SessionState s) =>
      s is SessionSignedIn && s.user.status == UserStatus.active;

  Future<void> _begin() async {
    if (_started) return;
    _started = true;
    final push = ref.read(pushServiceProvider);
    if (!await push.start() || !mounted) {
      _started = false;
      return;
    }
    await _register(await push.token());
    if (!mounted) return;
    _subs
      ..add(push.tokenRefreshes.listen(_register))
      ..add(push.arrivedWhileOpen
          .listen((_) => ref.invalidate(notificationFeedProvider)))
      ..add(push.openedLinks.listen(_open));
  }

  Future<void> _register(String? token) async {
    if (token == null) return;
    try {
      await ref
          .read(deviceRepositoryProvider)
          .register(token, ref.read(pushServiceProvider).platform);
    } catch (_) {
      // It is tried again at the next launch; there is nothing useful to tell the person.
    }
  }

  void _open(String link) {
    final route = routeForLink(link);
    if (route != null) {
      ref.read(routerProvider).push(route);
    }
  }

  void _end() {
    for (final s in _subs) {
      unawaited(s.cancel());
    }
    _subs.clear();
    _started = false;
  }

  @override
  void initState() {
    super.initState();
    // Already signed in when the app starts (a stored session).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _isActive(ref.read(sessionControllerProvider))) {
        unawaited(_begin());
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(sessionControllerProvider, (prev, next) {
      if (_isActive(next)) {
        unawaited(_begin());
      } else {
        _end();
      }
    });
    return widget.child;
  }
}
