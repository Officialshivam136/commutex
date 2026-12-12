import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'config/app_config.dart';
import 'network/api_client.dart';
import 'network/session_expiry_bus.dart';
import 'network/token_storage.dart';

/// Overridden in main() once preferences have loaded, so reading them is synchronous everywhere.
final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError(
      'sharedPreferencesProvider must be overridden in main()'),
);

final appConfigProvider =
    Provider<AppConfig>((ref) => AppConfig.fromEnvironment());

final tokenStorageProvider =
    Provider<TokenStorage>((ref) => SecureTokenStorage());

final sessionExpiryBusProvider = Provider<SessionExpiryBus>((ref) {
  final bus = SessionExpiryBus();
  ref.onDispose(bus.dispose);
  return bus;
});

final apiClientProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    baseUrl: ref.watch(appConfigProvider).apiUrl,
    tokens: ref.watch(tokenStorageProvider),
    expiryBus: ref.watch(sessionExpiryBusProvider),
  );
});
