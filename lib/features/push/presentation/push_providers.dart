import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/device_repository.dart';
import '../domain/push_service.dart';

/// Overridden in main() with the Firebase service on phones. Tests and the web use this no-op.
final pushServiceProvider =
    Provider<PushService>((ref) => const NoPushService());

final deviceRepositoryProvider = Provider<DeviceRepository>(
  (ref) => DeviceRepository(ref.watch(apiClientProvider)),
);

/// Removes this phone from the signed-in person's devices. Call before signing out, while the session still works.
/// Never throws: failing to unregister must not stop someone signing out.
Future<void> unregisterThisDevice(Ref ref) async {
  final push = ref.read(pushServiceProvider);
  try {
    final token = await push.token();
    if (token != null) {
      await ref.read(deviceRepositoryProvider).unregister(token);
    }
    await push.deleteToken();
  } catch (_) {}
}
