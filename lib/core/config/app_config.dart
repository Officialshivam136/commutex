import 'package:flutter/foundation.dart' show kIsWeb, kReleaseMode;

/// Build-time configuration, supplied with --dart-define. Nothing secret belongs here:
/// the app holds no API keys, only the address of the backend.
///
///   flutter run --dart-define=API_BASE_URL=https://commutex.example.com
///
/// On the Android emulator, 10.0.2.2 is the host machine: --dart-define=API_BASE_URL=http://10.0.2.2:4000
/// A web build with no setting talks to the origin that served it (the API has no CORS, so it must be the same origin).
class AppConfig {
  const AppConfig({required this.apiBaseUrl});

  static const _defined = String.fromEnvironment('API_BASE_URL');
  static const _defaultBaseUrl = 'http://localhost:4000';

  factory AppConfig.fromEnvironment() {
    final url = _defined.isNotEmpty
        ? _defined
        : (kIsWeb ? Uri.base.origin : _defaultBaseUrl);
    // A store build must never talk to the server in plain text: fail at start-up, not silently on a user's phone.
    if (!kIsWeb) requireSecureForRelease(url, release: kReleaseMode);
    return AppConfig(apiBaseUrl: url);
  }

  /// Throws unless [url] is https, when [release] is true. Debug builds may use http (a local server or emulator).
  static void requireSecureForRelease(String url, {required bool release}) {
    if (release && !url.toLowerCase().startsWith('https://')) {
      throw StateError(
          'Release builds must use an https:// API_BASE_URL (got "$url"). Build with --dart-define=API_BASE_URL=https://your-domain.');
    }
  }

  /// Server origin without a trailing slash and without the /api prefix.
  final String apiBaseUrl;

  /// Root of the REST API.
  String get apiUrl => '${apiBaseUrl.replaceAll(RegExp(r'/+$'), '')}/api';
}
